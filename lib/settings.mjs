// Vercel Blob üzerinde saklanan ekran ayarları.
// Yerel `node server.mjs` bu modülü kullanmaz; ayarlarını ayarlar.json'da tutar.

import { get, put } from "@vercel/blob";
import defaultSettings from "./default-settings.mjs";

export const DEFAULT_TITLE = "FİYAT EKRANI";
export const HAS_CODE = "GAUTRY";

const CACHE_MS = 3000;

let cache = { path: null, value: null, at: 0 };

function environmentName() {
  const env = String(process.env.VERCEL_ENV || "").toLowerCase();
  if (env === "production" || env === "preview") return env;
  return "development";
}

export function settingsPath() {
  return `settings/${environmentName()}.json`;
}

function clampNumber(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeSettings(input) {
  const source = input && typeof input === "object" ? input : {};

  const titleRaw = typeof source.title === "string" ? source.title : "";
  const title =
    titleRaw.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40) || DEFAULT_TITLE;

  // Eski tek "hasOffset" ayarıyla uyumluluk: iki tarafa da uygula.
  const legacyHasOffset = clampNumber(source.hasOffset, -100000, 100000, 0);
  const hasBidOffset =
    source.hasBidOffset === undefined
      ? legacyHasOffset
      : clampNumber(source.hasBidOffset, -100000, 100000, 0);
  const hasAskOffset =
    source.hasAskOffset === undefined
      ? legacyHasOffset
      : clampNumber(source.hasAskOffset, -100000, 100000, 0);

  const margins = {};
  if (source.margins && typeof source.margins === "object") {
    for (const [code, value] of Object.entries(source.margins)) {
      if (!value || typeof value !== "object") continue;

      const bidTL = clampNumber(value.bidTL, 0, 1_000_000, 0);
      const askTL = clampNumber(value.askTL, 0, 1_000_000, 0);

      if (bidTL > 0 || askTL > 0) {
        margins[String(code)] = { bidTL, askTL };
      }
    }
  }

  const names = {};
  if (source.names && typeof source.names === "object") {
    for (const [code, value] of Object.entries(source.names)) {
      if (typeof value !== "string") continue;

      const name = value
        .replace(/[\u0000-\u001f]/g, "")
        .trim()
        .slice(0, 40);

      if (name) names[String(code)] = name;
    }
  }

  return { title, hasBidOffset, hasAskOffset, margins, names };
}

export function fallbackSettings() {
  return sanitizeSettings(defaultSettings);
}

export function applySettings(rawPrices, sourceSettings) {
  const list = Array.isArray(rawPrices) ? rawPrices : [];

  return list.map((price) => {
    const hasBidAdjustment =
      price.code === HAS_CODE ? Number(sourceSettings.hasBidOffset) || 0 : 0;
    const hasAskAdjustment =
      price.code === HAS_CODE ? Number(sourceSettings.hasAskOffset) || 0 : 0;

    const baseBid = price.bid + hasBidAdjustment;
    const baseAsk = price.ask + hasAskAdjustment;

    const margin = sourceSettings.margins?.[price.code] || {
      bidTL: 0,
      askTL: 0,
    };

    const bid = Math.max(0, baseBid - (Number(margin.bidTL) || 0));
    const ask = Math.max(0, baseAsk + (Number(margin.askTL) || 0));

    return {
      ...price,
      bid: Number(bid.toFixed(4)),
      ask: Number(ask.toFixed(4)),
      rawBid: price.bid,
      rawAsk: price.ask,
      hasBidOffset: hasBidAdjustment,
      hasAskOffset: hasAskAdjustment,
      bidTL: Number(margin.bidTL) || 0,
      askTL: Number(margin.askTL) || 0,
    };
  });
}

function cacheIsValid(path) {
  return cache.value && cache.path === path && Date.now() - cache.at < CACHE_MS;
}

export async function readSettings({ fresh = false } = {}) {
  const path = settingsPath();

  if (!fresh && cacheIsValid(path)) {
    return cache.value;
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return fallbackSettings();
  }

  try {
    const result = await get(path, { access: "private", useCache: false });

    if (!result || result.statusCode !== 200) {
      const fallback = fallbackSettings();
      cache = { path, value: fallback, at: Date.now() };
      return fallback;
    }

    const data = await new Response(result.stream).json();
    const value = sanitizeSettings(data);
    cache = { path, value, at: Date.now() };
    return value;
  } catch (error) {
    console.error("[settings] Blob okunamadı:", error?.message || error);
    return fallbackSettings();
  }
}

export async function writeSettings(input) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("Ayar deposu yapılandırılmamış");
  }

  const path = settingsPath();
  const value = sanitizeSettings(input);

  await put(path, JSON.stringify(value, null, 2), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });

  cache = { path, value, at: Date.now() };
  return value;
}

export function invalidateSettingsCache() {
  cache = { path: null, value: null, at: 0 };
}
