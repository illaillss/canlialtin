// Sunucu tarafında tek seferlik fiyat anlık görüntüsü.
// Canlı ekran /ws aktarımı üzerinden upstream WebSocket'ine bağlanır; bu
// modül /ws aktarımı, /api/prices ve CSV gibi uç noktalar için kullanılır.

import { applySettings } from "./settings.js";

const DEFAULT_UPSTREAM =
  "wss://sslsocket.aifanet.com/5.250.255.173/14002";

const prevAsk = new Map();
let cache = { at: 0, raw: [] };
let pending = null;

export function upstreamUrl(env) {
  return env?.UPSTREAM_URL || DEFAULT_UPSTREAM;
}

// Workers fetch yalnızca http/https şemalarını kabul eder. WebSocket
// yükseltmesi için wss:// -> https://, ws:// -> http:// dönüşümü yapılır.
function fetchUrl(env) {
  const url = new URL(upstreamUrl(env));

  if (url.protocol === "wss:") url.protocol = "https:";
  else if (url.protocol === "ws:") url.protocol = "http:";

  return url.toString();
}

function parseMessage(raw) {
  let data;

  try {
    const text =
      typeof raw === "string"
        ? raw
        : raw instanceof ArrayBuffer
          ? new TextDecoder().decode(raw)
          : String(raw);
    data = JSON.parse(text);
  } catch {
    return null;
  }

  if (!Array.isArray(data)) return null;

  const next = [];

  for (const item of data) {
    if (!item || typeof item.Code !== "string") continue;

    const ask = Number(item.Ask);
    const bid = Number(item.Bid);
    if (!Number.isFinite(ask) || !Number.isFinite(bid)) continue;

    const previous = prevAsk.get(item.Code);
    let change = 0;

    if (previous !== undefined && previous !== 0 && ask !== previous) {
      change = Number(((1 - previous / ask) * 100).toFixed(2));
    }

    prevAsk.set(item.Code, ask);

    next.push({
      code: item.Code,
      category: item.Category || "DİĞER",
      description: item.Description || "",
      bid,
      ask,
      time: item.Time || null,
      change,
    });
  }

  return next.length ? next : null;
}

async function fetchOnce(env, timeoutMs) {
  const controller = new AbortController();

  return new Promise((resolve, reject) => {
    let settled = false;
    let socket = null;
    let timer = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);

      try {
        socket?.close();
      } catch {
        // Bağlantı zaten kapanmış olabilir.
      }

      fn(value);
    };

    const fail = (error) => finish(reject, error);

    timer = setTimeout(() => {
      try {
        controller.abort();
      } catch {
        // Abort desteklenmiyorsa yalnızca zaman aşımı hatası döndür.
      }

      fail(new Error("Upstream zaman aşımı"));
    }, timeoutMs);

    (async () => {
      try {
        const response = await fetch(fetchUrl(env), {
          headers: { Upgrade: "websocket" },
          signal: controller.signal,
        });

        if (settled) {
          try {
            response.webSocket?.close();
          } catch {
            // Bağlantı zaten kapanmış olabilir.
          }
          return;
        }

        socket = response.webSocket;

        if (!socket) {
          throw new Error(
            `Upstream WebSocket yükseltmesi başarısız (HTTP ${response.status})`
          );
        }

        socket.accept();

        socket.addEventListener("message", (event) => {
          const next = parseMessage(event.data);
          if (next) finish(resolve, next);
        });

        socket.addEventListener("error", () => {
          fail(new Error("Upstream bağlantı hatası"));
        });

        socket.addEventListener("close", () => {
          fail(new Error("Upstream bağlantısı kapandı"));
        });
      } catch (error) {
        fail(error);
      }
    })();
  });
}

export async function fetchRawPrices(
  env,
  { timeoutMs = 9000, maxAgeMs = 2000 } = {}
) {
  if (cache.raw.length && Date.now() - cache.at < maxAgeMs) {
    return cache.raw;
  }

  if (pending) return pending;

  pending = fetchOnce(env, timeoutMs)
    .then((raw) => {
      cache = { at: Date.now(), raw };
      return raw;
    })
    .catch((error) => {
      if (cache.raw.length) {
        console.error(
          "[feed] Upstream alınamadı, son veri kullanılıyor:",
          error?.message || error
        );
        return cache.raw;
      }

      throw error;
    })
    .finally(() => {
      pending = null;
    });

  return pending;
}

export function buildSnapshot(rawPrices, settings) {
  const list = Array.isArray(rawPrices) ? rawPrices : [];

  return {
    status: list.length ? "connected" : "reconnecting",
    title: settings.title,
    announcement: settings.announcement || "",
    phone: settings.phone || "",
    instagram: settings.instagram || "",
    x: settings.x || "",
    maps: settings.maps || "",
    names: settings.names,
    footnotes: settings.footnotes || {},
    lastUpdate: list.length ? new Date().toISOString() : null,
    prices: applySettings(list, settings),
  };
}

function csvEscape(value) {
  const text = String(value ?? "");
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function decimal(value, digits) {
  return Number(value).toFixed(digits).replace(".", ",");
}

export function buildCsv(snapshot) {
  const header = [
    "Zaman",
    "Kategori",
    "Kod",
    "Açıklama",
    "Alış",
    "Satış",
    "Değişim %",
  ];

  const rows = snapshot.prices.map((price) => [
    snapshot.lastUpdate ?? "",
    price.category,
    price.code,
    price.description,
    decimal(price.bid, 2),
    decimal(price.ask, 2),
    decimal(price.change, 2),
  ]);

  return (
    [header, ...rows]
      .map((row) => row.map(csvEscape).join(";"))
      .join("\r\n") + "\r\n"
  );
}
