// Ekran ayarları ve kâr oranları: Cloudflare Workers KV.
// KV boşsa proje kökündeki ayarlar.json / kar-oranlari.json varsayılanları
// kullanılır.

import defaultSettingsJson from "../ayarlar.json";
import legacyRatesJson from "../kar-oranlari.json";

export const DEFAULT_TITLE = "FİYAT EKRANI";
export const HAS_CODE = "GAUTRY";
export const SETTINGS_KEY = "ayarlar";
export const RATES_KEY = "kar-oranlari";

function clampNumber(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeMargins(input) {
  const margins = {};

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return margins;
  }

  for (const [code, value] of Object.entries(input)) {
    if (!value || typeof value !== "object") continue;

    const bidTL = clampNumber(value.bidTL, 0, 1_000_000, 0);
    const askTL = clampNumber(value.askTL, 0, 1_000_000, 0);

    if (bidTL > 0 || askTL > 0) {
      margins[String(code)] = { bidTL, askTL };
    }
  }

  return margins;
}

export function sanitizePhone(input) {
  if (typeof input !== "string") return "";

  let digits = input.replace(/\D/g, "");
  if (!digits) return "";

  // Türkiye yerel formatı: 05xxxxxxxxx -> 905xxxxxxxxx
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = "90" + digits.slice(1);
  }

  return digits.slice(0, 15);
}

export function sanitizeSettings(input) {
  const source = input && typeof input === "object" ? input : {};

  const titleRaw = typeof source.title === "string" ? source.title : "";
  const title =
    titleRaw.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40) ||
    DEFAULT_TITLE;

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

  return {
    title,
    phone: sanitizePhone(source.phone),
    hasBidOffset,
    hasAskOffset,
    margins: sanitizeMargins(source.margins),
    names,
  };
}

export function fallbackSettings() {
  return sanitizeSettings(defaultSettingsJson);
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

function kv(env) {
  if (!env || !env.AYARLAR_KV) {
    throw new Error("AYARLAR_KV binding'i tanımlı değil");
  }
  return env.AYARLAR_KV;
}

export async function readSettings(env) {
  try {
    // KV önbelleğini en aza indir; ayar değişiklikleri diğer bölgelerde
    // en geç 30 saniye içinde görünür.
    const stored = await kv(env).get(SETTINGS_KEY, {
      type: "json",
      cacheTtl: 30,
    });

    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      return sanitizeSettings(stored);
    }
  } catch (error) {
    console.error("[settings] KV okunamadı:", error?.message || error);
  }

  return fallbackSettings();
}

export async function writeSettings(env, input) {
  const value = sanitizeSettings(input);
  const store = kv(env);

  await store.put(SETTINGS_KEY, JSON.stringify(value));

  // Kâr oranlarını ayrı anahtarda da güncel tut.
  try {
    await store.put(RATES_KEY, JSON.stringify(value.margins));
  } catch (error) {
    console.error(
      "[settings] Kâr oranları yazılamadı:",
      error?.message || error
    );
  }

  return value;
}

export async function readRates(env) {
  try {
    const stored = await kv(env).get(RATES_KEY, {
      type: "json",
      cacheTtl: 30,
    });

    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      return sanitizeMargins(stored);
    }
  } catch (error) {
    console.error("[settings] Kâr oranları okunamadı:", error?.message || error);
  }

  const legacy = sanitizeMargins(legacyRatesJson);
  if (Object.keys(legacy).length > 0) return legacy;

  // kar-oranlari.json boşsa güncel varsayılanlar ayarlar.json'daki margins.
  const settings = await readSettings(env);
  return settings.margins;
}

export async function writeRates(env, input) {
  const rates = sanitizeMargins(input);
  const store = kv(env);
  const settings = await readSettings(env);
  const nextSettings = { ...settings, margins: rates };

  await store.put(RATES_KEY, JSON.stringify(rates));
  await store.put(SETTINGS_KEY, JSON.stringify(nextSettings));

  return { rates, settings: nextSettings };
}
