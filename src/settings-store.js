// Ekran ayarları ve kâr oranları için güçlü tutarlı Durable Object deposu.
//
// İlk çalıştırmada mevcut Workers KV verisi (yoksa ayarlar.json /
// kar-oranlari.json varsayılanları) bu depoya kopyalanır. Sonraki tüm
// okuma/yazmalar doğrudan buradan yapılır; yazımlar WebSocket ile tüm açık
// istemcilere anında yayınlanır ve KV'ye yedek olarak eşlenir.

import { json, text } from "./http.js";
import {
  RATES_KEY,
  SETTINGS_KEY,
  fallbackSettings,
  readRates,
  readSettings,
  sanitizeMargins,
  sanitizeSettings,
} from "./settings.js";

const STORAGE_SETTINGS_KEY = "settings";
const STORAGE_RATES_KEY = "rates";

function parseStoredObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : null;
}

export class SettingsStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.settings = null;
    this.rates = null;

    this.ctx.blockConcurrencyWhile(async () => {
      await this.load();
    });
  }

  async load() {
    let stored = new Map();

    try {
      stored = await this.ctx.storage.get([
        STORAGE_SETTINGS_KEY,
        STORAGE_RATES_KEY,
      ]);
    } catch (error) {
      console.error(
        "[settings-store] Depo okunamadı:",
        error?.message || error
      );
    }

    const storedSettings = parseStoredObject(
      stored instanceof Map ? stored.get(STORAGE_SETTINGS_KEY) : null
    );
    const storedRates = parseStoredObject(
      stored instanceof Map ? stored.get(STORAGE_RATES_KEY) : null
    );

    let settings;
    if (storedSettings) {
      settings = sanitizeSettings(storedSettings);
    } else {
      try {
        settings = sanitizeSettings(await readSettings(this.env));
      } catch (error) {
        console.error(
          "[settings-store] KV ayarları okunamadı:",
          error?.message || error
        );
        settings = fallbackSettings();
      }
    }

    let rates;
    if (storedRates) {
      rates = sanitizeMargins(storedRates);
    } else if (storedSettings) {
      rates = sanitizeMargins(settings.margins);
    } else {
      try {
        rates = sanitizeMargins(await readRates(this.env));
      } catch (error) {
        console.error(
          "[settings-store] KV kâr oranları okunamadı:",
          error?.message || error
        );
        rates = sanitizeMargins(settings.margins);
      }
    }

    this.settings = settings;
    this.rates = rates;

    if (!storedSettings || !storedRates) {
      try {
        await this.ctx.storage.put({
          [STORAGE_SETTINGS_KEY]: this.settings,
          [STORAGE_RATES_KEY]: this.rates,
        });
      } catch (error) {
        console.error(
          "[settings-store] Başlangıç verisi yazılamadı:",
          error?.message || error
        );
      }
    }
  }

  ensureLoaded() {
    if (!this.settings || !this.rates) {
      return this.load();
    }
    return Promise.resolve();
  }

  async mirrorToKv(settings, rates) {
    const kv = this.env?.AYARLAR_KV;
    if (!kv) return;

    try {
      await Promise.all([
        kv.put(SETTINGS_KEY, JSON.stringify(settings)),
        kv.put(RATES_KEY, JSON.stringify(rates)),
      ]);
    } catch (error) {
      console.error("[settings-store] KV yedeği yazılamadı:", error?.message || error);
    }
  }

  broadcast() {
    const message = JSON.stringify({
      type: "settings",
      settings: this.settings,
    });

    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(message);
      } catch {
        // Kapanmış soketleri yoksay.
      }
    }
  }

  sendSettings(socket) {
    try {
      socket.send(
        JSON.stringify({
          type: "settings",
          settings: this.settings,
        })
      );
    } catch {
      // Soket kapanmış olabilir.
    }
  }

  async handleWebSocket(request) {
    const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
    if (upgrade !== "websocket") {
      return text("WebSocket yükseltmesi gerekli", 426, {
        Upgrade: "websocket",
      });
    }

    await this.ensureLoaded();

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    this.sendSettings(server);

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (url.pathname === "/ws-settings") {
      if (method !== "GET") {
        return text("Yalnızca GET desteklenir", 405, { Allow: "GET" });
      }
      return this.handleWebSocket(request);
    }

    await this.ensureLoaded();

    if (url.pathname === "/settings") {
      if (method === "GET") {
        return json(this.settings);
      }

      if (method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return json({ ok: false, error: "Geçersiz JSON" }, 400);
        }

        const settings = sanitizeSettings(body);
        const rates = sanitizeMargins(settings.margins);

        await this.ctx.storage.put({
          [STORAGE_SETTINGS_KEY]: settings,
          [STORAGE_RATES_KEY]: rates,
        });

        this.settings = settings;
        this.rates = rates;

        this.broadcast();
        this.ctx.waitUntil(this.mirrorToKv(settings, rates));

        return json({ ok: true, settings });
      }

      return text("Yöntem desteklenmiyor", 405, { Allow: "GET, POST" });
    }

    if (url.pathname === "/rates") {
      if (method === "GET") {
        return json(this.rates);
      }

      if (method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return json({ ok: false, error: "Geçersiz JSON" }, 400);
        }

        const input =
          body && body.margins && typeof body.margins === "object"
            ? body.margins
            : body;
        const rates = sanitizeMargins(input);
        const settings = sanitizeSettings({
          ...this.settings,
          margins: rates,
        });

        await this.ctx.storage.put({
          [STORAGE_SETTINGS_KEY]: settings,
          [STORAGE_RATES_KEY]: rates,
        });

        this.settings = settings;
        this.rates = rates;

        this.broadcast();
        this.ctx.waitUntil(this.mirrorToKv(settings, rates));

        return json({ ok: true, rates, settings });
      }

      return text("Yöntem desteklenmiyor", 405, { Allow: "GET, POST" });
    }

    return json({ ok: false, error: "Bulunamadı" }, 404);
  }

  async webSocketMessage(socket, message) {
    if (typeof message !== "string") return;

    try {
      const data = JSON.parse(message);
      if (data && data.type === "ping") {
        await this.ensureLoaded();
        this.sendSettings(socket);
      }
    } catch {
      // Bilinmeyen mesajları yoksay.
    }
  }

  async webSocketClose(socket, code, reason) {
    try {
      socket.close(
        Number.isInteger(code) && code >= 1000 && code < 5000 ? code : 1000,
        typeof reason === "string" ? reason : ""
      );
    } catch {
      // Soket zaten kapanmış olabilir.
    }
  }

  async webSocketError(socket) {
    try {
      socket.close(1011, "WebSocket hatası");
    } catch {
      // Soket zaten kapanmış olabilir.
    }
  }
}
