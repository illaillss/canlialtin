// Canlı fiyat akışı için tekil Durable Object.
//
// Tüm ziyaretçiler aynı "global-price-hub" örneğine bağlanır. Bu sınıf
// upstream WebSocket'ine yalnızca bir kez bağlanır, gelen her mesajı
// önbelleğe alıp bağlı tüm istemcilere dağıtır. Upstream bağlantısı
// koparsa ve en az bir istemci varsa 1 saniye sonra yeniden bağlanır;
// son istemci ayrıldığında upstream bağlantısı kapatılır.
//
// Ayrıca Worker'daki ayar kaydetme rotaları /internal/broadcast-settings
// üzerinden güncel ayarları buraya iletir; ayarlar fiyat akışıyla aynı /ws
// kanalından { type: "settings", data: settings } biçiminde dağıtılır.

import { json, text } from "./http.js";
import { upstreamUrl } from "./feed.js";

const RECONNECT_DELAY_MS = 1000;
const UPSTREAM_CONNECT_TIMEOUT_MS = 10_000;

function upstreamFetchUrl(env) {
  const url = new URL(upstreamUrl(env));

  if (url.protocol === "wss:") url.protocol = "https:";
  else if (url.protocol === "ws:") url.protocol = "http:";

  return url.toString();
}

function closeQuietly(socket, code = 1000) {
  if (!socket) return;

  try {
    if (
      socket.readyState === WebSocket.CLOSED ||
      socket.readyState === WebSocket.CLOSING
    ) {
      return;
    }
    socket.close(code);
  } catch {
    try {
      socket.close();
    } catch {
      // Bağlantı zaten kapanmış olabilir.
    }
  }
}

export class PriceHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.clients = new Set();
    this.upstream = null;
    this.upstreamPromise = null;
    this.reconnectTimer = null;
    this.lastMessage = null;
    this.lastSettings = null;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/internal/broadcast-settings") {
      return this.handleBroadcastSettings(request);
    }

    if (request.method.toUpperCase() !== "GET") {
      return text("Yalnızca GET desteklenir", 405, { Allow: "GET" });
    }

    const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
    if (upgrade !== "websocket") {
      return text("WebSocket yükseltmesi gerekli", 426, {
        Upgrade: "websocket",
      });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.accept();
    this.clients.add(server);

    server.addEventListener("close", () => {
      this.removeClient(server);
    });

    server.addEventListener("error", () => {
      this.removeClient(server);
      closeQuietly(server, 1011);
    });

    // Yeni ziyaretçiye son bilinen fiyat ve ayar mesajlarını beklemeden gönder.
    if (this.lastMessage !== null) {
      this.sendToClient(server, this.lastMessage);
    }

    if (this.lastSettings !== null) {
      this.sendToClient(server, this.settingsMessage());
    }

    this.ensureUpstream();

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  settingsMessage() {
    return JSON.stringify({
      type: "settings",
      data: this.lastSettings,
    });
  }

  async handleBroadcastSettings(request) {
    const method = request.method.toUpperCase();
    if (method !== "POST" && method !== "PUT") {
      return json(
        { ok: false, error: "Yöntem desteklenmiyor" },
        405,
        { Allow: "POST, PUT" }
      );
    }

    let settings;
    try {
      settings = await request.json();
    } catch {
      return json({ ok: false, error: "Geçersiz JSON" }, 400);
    }

    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      return json({ ok: false, error: "Geçersiz ayarlar" }, 400);
    }

    this.lastSettings = settings;
    this.broadcast(this.settingsMessage());

    return json({ ok: true, clients: this.clients.size });
  }

  sendToClient(client, message) {
    if (!this.clients.has(client)) return false;

    if (client.readyState !== WebSocket.OPEN) {
      this.removeClient(client);
      return false;
    }

    try {
      client.send(message);
      return true;
    } catch {
      this.removeClient(client);
      closeQuietly(client, 1011);
      return false;
    }
  }

  broadcast(message) {
    for (const client of [...this.clients]) {
      this.sendToClient(client, message);
    }
  }

  removeClient(client) {
    this.clients.delete(client);

    if (this.clients.size === 0) {
      this.stopUpstream();
    }
  }

  ensureUpstream() {
    if (this.clients.size === 0) return;
    if (this.upstream || this.upstreamPromise) return;

    this.clearReconnectTimer();

    const attempt = this.openUpstream()
      .catch((error) => {
        console.error(
          "[price-hub] Upstream bağlantısı kurulamadı:",
          error?.message || error
        );
        this.scheduleReconnect();
      })
      .finally(() => {
        if (this.upstreamPromise === attempt) {
          this.upstreamPromise = null;
        }
      });

    this.upstreamPromise = attempt;
    this.ctx.waitUntil(attempt);
  }

  async openUpstream() {
    let response;
    const controller = new AbortController();
    const connectTimer = setTimeout(
      () => controller.abort(),
      UPSTREAM_CONNECT_TIMEOUT_MS
    );

    try {
      response = await fetch(upstreamFetchUrl(this.env), {
        headers: { Upgrade: "websocket" },
        signal: controller.signal,
      });
    } catch (error) {
      console.error(
        "[price-hub] Upstream bağlanamadı:",
        error?.message || error
      );
      this.scheduleReconnect();
      return;
    } finally {
      clearTimeout(connectTimer);
    }

    const socket = response.webSocket;

    if (!socket) {
      console.error(
        `[price-hub] Upstream WebSocket yükseltmesi başarısız (HTTP ${response.status})`
      );
      this.scheduleReconnect();
      return;
    }

    // Bağlantı kurulana kadar tüm istemciler ayrılmış veya başka bir
    // upstream bağlantısı zaten açılmışsa yenisini tutma.
    if (this.clients.size === 0 || this.upstream) {
      closeQuietly(socket);
      return;
    }

    this.upstream = socket;

    try {
      socket.accept();
    } catch (error) {
      console.error(
        "[price-hub] Upstream soketi kabul edilemedi:",
        error?.message || error
      );
      if (this.upstream === socket) this.upstream = null;
      closeQuietly(socket);
      this.scheduleReconnect();
      return;
    }

    socket.addEventListener("message", (event) => {
      this.handleUpstreamMessage(socket, event);
    });

    socket.addEventListener("close", () => {
      this.handleUpstreamClosed(socket);
    });

    socket.addEventListener("error", () => {
      this.handleUpstreamError(socket);
    });
  }

  handleUpstreamMessage(socket, event) {
    if (this.upstream !== socket) return;

    this.lastMessage = event.data;
    this.broadcast(event.data);
  }

  handleUpstreamClosed(socket) {
    if (this.upstream !== socket) return;

    this.upstream = null;
    this.scheduleReconnect();
  }

  handleUpstreamError(socket) {
    if (this.upstream !== socket) return;

    this.upstream = null;
    closeQuietly(socket, 1011);
    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (this.clients.size === 0) return;
    if (this.reconnectTimer !== null) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureUpstream();
    }, RECONNECT_DELAY_MS);
  }

  clearReconnectTimer() {
    if (this.reconnectTimer === null) return;

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  stopUpstream() {
    this.clearReconnectTimer();

    const socket = this.upstream;
    this.upstream = null;

    if (socket) {
      closeQuietly(socket, 1000);
    }
  }
}
