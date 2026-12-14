// Sunucu tarafında tek seferlik fiyat anlık görüntüsü.
// Canlı ekran doğrudan upstream WebSocket'ine bağlanır; bu modül yalnızca
// /api/prices ve CSV gibi istek-başına uç noktalar için kullanılır.

import { applySettings } from "./settings.mjs";

const UPSTREAM =
  process.env.UPSTREAM_URL || "wss://sslsocket.aifanet.com/5.250.255.173/14002";

const prevAsk = new Map();
let cache = { at: 0, raw: [] };

export function upstreamUrl() {
  return UPSTREAM;
}

function parseMessage(raw) {
  let data;
  try {
    data = JSON.parse(raw);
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

export async function fetchRawPrices({ timeoutMs = 9000, maxAgeMs = 2000 } = {}) {
  if (cache.raw.length && Date.now() - cache.at < maxAgeMs) {
    return cache.raw;
  }

  const raw = await new Promise((resolve, reject) => {
    let settled = false;
    let socket = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // Bağlantı zaten kapanmış olabilir.
      }
      fn(value);
    };

    const timer = setTimeout(() => {
      finish(reject, new Error("Upstream zaman aşımı"));
    }, timeoutMs);

    try {
      socket = new WebSocket(UPSTREAM);
    } catch (error) {
      finish(reject, error);
      return;
    }

    socket.onmessage = (event) => {
      const next = parseMessage(event.data);
      if (next) finish(resolve, next);
    };

    socket.onerror = () => {
      finish(reject, new Error("Upstream bağlantı hatası"));
    };

    socket.onclose = () => {
      finish(reject, new Error("Upstream bağlantısı kapandı"));
    };
  });

  cache = { at: Date.now(), raw };
  return raw;
}

export function buildSnapshot(rawPrices, settings) {
  const list = Array.isArray(rawPrices) ? rawPrices : [];

  return {
    status: list.length ? "connected" : "reconnecting",
    title: settings.title,
    lastUpdate: list.length ? new Date().toISOString() : null,
    prices: applySettings(list, settings),
  };
}
