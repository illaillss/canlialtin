// Ekran ayarları ve kâr oranları için doğrulama, KV yedeği ve varsayılanlar.
// Asıl depo SettingsStore Durable Object'idir; KV boşsa veya Durable Object
// kullanılamazsa proje kökündeki ayarlar.json / kar-oranlari.json
// varsayılanları kullanılır.

import defaultSettingsJson from "../ayarlar.json";
import legacyRatesJson from "../kar-oranlari.json";

export const DEFAULT_TITLE = "FİYAT EKRANI";
export const HAS_CODE = "GAUTRY";
export const BILEZIK_CODE = "BILEZIK22";
export const DEFAULT_BILEZIK_BID_MULTIPLIER = 0.908;
export const DEFAULT_BILEZIK_ASK_MULTIPLIER = 0.93;
export const FOOTNOTE_MAX_LENGTH = 120;
export const MULTIPLIER_MAX = 1000;
export const SETTINGS_KEY = "ayarlar";
export const RATES_KEY = "kar-oranlari";

function clampNumber(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeMultiplier(value, fallback) {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim().replace(",", ".");
  if (!text) return fallback;

  const n = Number(text);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MULTIPLIER_MAX, Math.max(0, n));
}

export function sanitizeBilezik(input) {
  const source =
    input && typeof input === "object" && !Array.isArray(input) ? input : {};

  return {
    bidMultiplier: sanitizeMultiplier(
      source.bidMultiplier,
      DEFAULT_BILEZIK_BID_MULTIPLIER
    ),
    askMultiplier: sanitizeMultiplier(
      source.askMultiplier,
      DEFAULT_BILEZIK_ASK_MULTIPLIER
    ),
  };
}

export function sanitizeFootnotes(input) {
  const footnotes = {};

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return footnotes;
  }

  for (const [code, value] of Object.entries(input)) {
    if (typeof value !== "string") continue;

    const key = String(code).slice(0, 40);
    if (!key) continue;

    const footnote = value
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, FOOTNOTE_MAX_LENGTH)
      .trim();

    if (footnote) footnotes[key] = footnote;
  }

  return footnotes;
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

function sanitizeSocialProfile(input, { hosts, origin }) {
  if (typeof input !== "string") return "";

  const raw = input
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 200);
  if (!raw) return "";

  // @kullaniciadi veya düz kullanıcı adı
  if (/^@?[A-Za-z0-9._]{1,30}$/.test(raw)) {
    const handle = raw.replace(/^@/, "");
    if (!handle || handle === "." || handle === "..") return "";
    return `${origin}/${handle}`;
  }

  let url;
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw)
      ? raw
      : `https://${raw.replace(/^\/+/, "")}`;
    url = new URL(candidate);
  } catch {
    return "";
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (url.username || url.password) return "";

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!hosts.includes(host)) return "";

  const path = url.pathname.replace(/\/{2,}/g, "/");
  const result = `${origin}${path === "/" ? "" : path}${url.search}`;
  return result.length <= 250 ? result : "";
}

export function sanitizeInstagram(input) {
  return sanitizeSocialProfile(input, {
    hosts: ["instagram.com", "instagr.am"],
    origin: "https://www.instagram.com",
  });
}

export function sanitizeX(input) {
  return sanitizeSocialProfile(input, {
    hosts: ["x.com", "twitter.com"],
    origin: "https://x.com",
  });
}

const MAPS_SEARCH_BASE = "https://www.google.com/maps/search/?api=1&query=";
const MAPS_GOOGLE_HOSTS = [
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.com.tr",
  "www.google.com.tr",
  "maps.google.com.tr",
];

// Google Maps bağlantısını (veya düz adres metnini) güvenli, kanonik bir
// harita bağlantısına dönüştürür. Düz adres Google Haritalar aramasına çevrilir.
export function sanitizeMaps(input) {
  if (typeof input !== "string") return "";

  const raw = input
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 1000);
  if (!raw) return "";

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  const looksLikeUrl =
    hasScheme ||
    raw.startsWith("//") ||
    (!/\s/.test(raw) &&
      /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i.test(raw));

  if (!looksLikeUrl) {
    const query = raw.slice(0, 300).replace(/\s+/g, " ").trim();
    if (!query) return "";

    const search = `${MAPS_SEARCH_BASE}${encodeURIComponent(query)}`;
    return search.length <= 1000 ? search : "";
  }

  let url;
  try {
    const candidate = hasScheme ? raw : `https://${raw.replace(/^\/+/, "")}`;
    url = new URL(candidate);
  } catch {
    return "";
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (url.username || url.password || url.port) return "";

  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/{2,}/g, "/");
  const isMapsPath = path === "/maps" || path.startsWith("/maps/");

  let allowed = false;
  if (MAPS_GOOGLE_HOSTS.includes(host)) {
    allowed = host.startsWith("maps.") || isMapsPath;
  } else if (host === "maps.app.goo.gl") {
    allowed = path !== "/";
  } else if (host === "goo.gl" || host === "www.goo.gl") {
    allowed = isMapsPath;
  }

  if (!allowed) return "";

  const result = `https://${host}${path}${url.search}${url.hash}`;
  return result.length <= 1000 ? result : "";
}

// Fiyat bölümünün üstünde sağdan sola kayan duyuru metni. Boşsa ekranda
// şerit hiç görünmez; satır sonları ve fazla boşluklar tek boşluğa indirilir.
// Karakter/uzunluk sınırı yoktur.
export function sanitizeAnnouncement(input) {
  if (typeof input !== "string") return "";

  return input
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
    announcement: sanitizeAnnouncement(source.announcement),
    phone: sanitizePhone(source.phone),
    instagram: sanitizeInstagram(source.instagram),
    x: sanitizeX(source.x),
    maps: sanitizeMaps(source.maps),
    hasBidOffset,
    hasAskOffset,
    margins: sanitizeMargins(source.margins),
    names,
    bilezik: sanitizeBilezik(source.bilezik),
    footnotes: sanitizeFootnotes(source.footnotes),
  };
}

export function fallbackSettings() {
  return sanitizeSettings(defaultSettingsJson);
}

function buildBilezikFromHas(hasPrice, bilezikSettings) {
  const bilezik = sanitizeBilezik(bilezikSettings);
  const bid = Math.max(0, hasPrice.bid * bilezik.bidMultiplier);
  const ask = Math.max(0, hasPrice.ask * bilezik.askMultiplier);

  return {
    code: BILEZIK_CODE,
    category: hasPrice.category || "KUYUMCU",
    description: "22 Ayar Bilezik",
    bid: Number(bid.toFixed(4)),
    ask: Number(ask.toFixed(4)),
    rawBid: hasPrice.bid,
    rawAsk: hasPrice.ask,
    hasBidOffset: 0,
    hasAskOffset: 0,
    bidTL: 0,
    askTL: 0,
    time: hasPrice.time ?? null,
    change: Number(hasPrice.change) || 0,
    synthetic: true,
    baseBid: hasPrice.bid,
    baseAsk: hasPrice.ask,
    bidMultiplier: bilezik.bidMultiplier,
    askMultiplier: bilezik.askMultiplier,
  };
}

export function applySettings(rawPrices, sourceSettings) {
  const list = Array.isArray(rawPrices) ? rawPrices : [];
  const settings = sourceSettings && typeof sourceSettings === "object"
    ? sourceSettings
    : {};

  const adjusted = list.map((price) => {
    const hasBidAdjustment =
      price.code === HAS_CODE ? Number(settings.hasBidOffset) || 0 : 0;
    const hasAskAdjustment =
      price.code === HAS_CODE ? Number(settings.hasAskOffset) || 0 : 0;

    const baseBid = price.bid + hasBidAdjustment;
    const baseAsk = price.ask + hasAskAdjustment;

    const margin = settings.margins?.[price.code] || {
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

  const hasIndex = adjusted.findIndex((price) => price.code === HAS_CODE);
  if (
    hasIndex === -1 ||
    adjusted.some((price) => price.code === BILEZIK_CODE)
  ) {
    return adjusted;
  }

  adjusted.splice(
    hasIndex + 1,
    0,
    buildBilezikFromHas(adjusted[hasIndex], settings.bilezik)
  );

  return adjusted;
}

function kv(env) {
  if (!env || !env.AYARLAR_KV) {
    throw new Error("AYARLAR_KV binding'i tanımlı değil");
  }
  return env.AYARLAR_KV;
}

export async function readSettings(env) {
  try {
    // KV yalnızca Durable Object tohumlama ve geri dönüş için okunur.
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
