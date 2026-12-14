/**
 * Şahap Kuyumcu – canlı fiyat sunucusu + ekran/kâr yönetimi
 *
 * Kaynak: https://www.sahapkuyumcu.com/Fiyat-Ekrani
 * Site bir Angular uygulamasıdır ve fiyatları REST API'den değil,
 * aşağıdaki WebSocket adresinden anlık olarak alır. Bu sunucu aynı
 * akışa bağlanır, gelen son görüntüyü bellekte tutar ve kendi
 * istemcilerine SSE (Server-Sent Events) ile dağıtır.
 *
 *   npm start                      -> http://localhost:3000
 *   PORT=8080 npm start            -> farklı port
 *
 * Uç noktalar:
 *   GET  /                  Canlı fiyat ekranı
 *   GET  /admin             Ekran ve kâr yönetimi paneli (giriş korumalı)
 *   GET  /admin/login       Yönetim giriş sayfası
 *   POST /api/admin/login   Kullanıcı adı + şifre ile giriş
 *   POST /api/admin/logout  Oturumu kapat
 *   GET  /api/admin/session Oturum durumu
 *   GET  /api/prices        Güncel fiyatlar (ayarlar uygulanmış, JSON)
 *   GET  /api/prices.csv    Güncel fiyatlar (Excel uyumlu CSV)
 *   GET  /api/stream        Canlı akış (SSE)
 *   GET  /api/admin/config  Ekran başlığı, has ayarları ve TL kârları
 *   POST /api/admin/config  Ayarları kaydet
 */

import { createServer } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Yerel geliştirme ortamı: proje klasöründeki .env.local varsa yükle.
try {
  process.loadEnvFile?.(fileURLToPath(new URL("./.env.local", import.meta.url)));
} catch {
  // .env.local yoksa ortam değişkenleri mevcut ortamdan okunur.
}

const UPSTREAM =
  process.env.UPSTREAM_URL || "wss://sslsocket.aifanet.com/5.250.255.173/14002";
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = fileURLToPath(new URL("./public", import.meta.url));
const SETTINGS_FILE = fileURLToPath(new URL("./ayarlar.json", import.meta.url));

const DEFAULT_TITLE = "FİYAT EKRANI";

// Yönetim paneli giriş bilgileri yalnızca ortam değişkenlerinden okunur.
const ADMIN_USER = process.env.ADMIN_USER || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const ADMIN_LOGIN_ENABLED = Boolean(ADMIN_USER && ADMIN_PASSWORD);

const SESSION_COOKIE = "sahap_admin";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 saat
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const LOGIN_BLOCK_MS = 5 * 60 * 1000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/**
 * Ayarlar:
 *   title        : Fiyat ekranında görünen başlık
 *   hasBidOffset : Has altın (GAU/TRY) alış fiyatına eklenecek TL (eksi olabilir)
 *   hasAskOffset : Has altın (GAU/TRY) satış fiyatına eklenecek TL (eksi olabilir)
 *   margins      : Kod -> { bidTL: alıştan düşülecek TL, askTL: satışa eklenecek TL }
 *   names        : Kod -> ürün için özel görünen ad (boşsa varsayılan ad)
 */
let settings = {
  title: DEFAULT_TITLE,
  hasBidOffset: 0,
  hasAskOffset: 0,
  margins: {},
  names: {},
};
try {
  settings = sanitizeSettings(JSON.parse(await readFile(SETTINGS_FILE, "utf8")));
} catch {
  // İlk çalıştırma: ayar dosyası henüz yok
}

/** Bellekteki son durum (fiyatlar ayarlar uygulanmış haldedir) */
const state = {
  status: "connecting", // connecting | connected | reconnecting
  title: settings.title,
  lastUpdate: null,
  prices: [],
};

/** Upstream'den gelen ham fiyatlar */
let rawPrices = [];

/** Kod -> son ham Ask (yüzde değişimi hesaplamak için) */
const prevAsk = new Map();
/** Açık SSE bağlantıları */
const clients = new Set();

/** Oturum belirteci -> son geçerlilik zamanı */
const sessions = new Map();
/** IP -> { count, startedAt, blockedUntil } */
const loginFailures = new Map();

let socket = null;
let retryMs = 1000;
let reconnectTimer = null;

// ---------------------------------------------------------------------------
// Ayarlar
// ---------------------------------------------------------------------------

function clampNumber(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeSettings(input) {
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
      const bidTL = clampNumber(value.bidTL, 0, 1000000, 0);
      const askTL = clampNumber(value.askTL, 0, 1000000, 0);
      if (bidTL > 0 || askTL > 0) {
        margins[code] = { bidTL, askTL };
      }
    }
  }

  const names = {};
  if (source.names && typeof source.names === "object") {
    for (const [code, value] of Object.entries(source.names)) {
      if (typeof value !== "string") continue;
      const name = value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
      if (name) names[code] = name;
    }
  }

  return { title, hasBidOffset, hasAskOffset, margins, names };
}

function applySettings() {
  state.title = settings.title;

  state.prices = rawPrices.map((p) => {
    const hasBidAdj = p.code === "GAUTRY" ? settings.hasBidOffset : 0;
    const hasAskAdj = p.code === "GAUTRY" ? settings.hasAskOffset : 0;
    const baseBid = p.bid + hasBidAdj;
    const baseAsk = p.ask + hasAskAdj;

    const m = settings.margins[p.code] || { bidTL: 0, askTL: 0 };
    const bid = Math.max(0, baseBid - m.bidTL);
    const ask = Math.max(0, baseAsk + m.askTL);

    return {
      ...p,
      bid: Number(bid.toFixed(4)),
      ask: Number(ask.toFixed(4)),
      rawBid: p.bid,
      rawAsk: p.ask,
      hasBidOffset: hasBidAdj,
      hasAskOffset: hasAskAdj,
      bidTL: m.bidTL,
      askTL: m.askTL,
    };
  });
}

// ---------------------------------------------------------------------------
// Yönetim oturumu
// ---------------------------------------------------------------------------

function secureEqual(a, b) {
  const hashA = createHash("sha256").update(String(a)).digest();
  const hashB = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}

function parseCookies(req) {
  const result = {};
  const header = req.headers.cookie;
  if (!header) return result;

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) result[name] = value;
  }
  return result;
}

function getSessionToken(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;

  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }

  // Her kullanımda oturum süresini uzat.
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function isAuthenticated(req) {
  return Boolean(getSessionToken(req));
}

function sessionCookie(token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

function expiredSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
}

function clientIp(req) {
  return req.socket.remoteAddress || "unknown";
}

function getLoginRetryAfter(ip) {
  const record = loginFailures.get(ip);
  if (!record) return 0;

  const now = Date.now();
  if (record.blockedUntil > now) {
    return Math.ceil((record.blockedUntil - now) / 1000);
  }

  if (record.blockedUntil && record.blockedUntil <= now) {
    loginFailures.delete(ip);
    return 0;
  }

  if (now - record.startedAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(ip);
    return 0;
  }

  return 0;
}

function recordLoginFailure(ip) {
  const now = Date.now();
  let record = loginFailures.get(ip);

  if (
    !record ||
    now - record.startedAt > LOGIN_WINDOW_MS ||
    (record.blockedUntil && record.blockedUntil <= now)
  ) {
    record = { count: 0, startedAt: now, blockedUntil: 0 };
  }

  record.count += 1;
  if (record.count >= LOGIN_MAX_FAILURES) {
    record.blockedUntil = now + LOGIN_BLOCK_MS;
  }
  loginFailures.set(ip, record);
}

// Süresi dolmuş oturumları ve eski giriş denemelerini temizle.
setInterval(() => {
  const now = Date.now();
  for (const [token, expiresAt] of sessions) {
    if (expiresAt <= now) sessions.delete(token);
  }
  for (const [ip, record] of loginFailures) {
    const expired = record.blockedUntil
      ? record.blockedUntil <= now
      : now - record.startedAt > LOGIN_WINDOW_MS;
    if (expired) loginFailures.delete(ip);
  }
}, 10 * 60 * 1000).unref();

// ---------------------------------------------------------------------------
// Upstream WebSocket
// ---------------------------------------------------------------------------

function connectUpstream() {
  clearTimeout(reconnectTimer);
  state.status = "connecting";
  broadcast();

  try {
    socket = new WebSocket(UPSTREAM);
  } catch (err) {
    console.error("[ws] bağlantı kurulamadı:", err.message);
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    state.status = "connected";
    retryMs = 1000;
    broadcast();
    console.log(`[ws] bağlandı: ${UPSTREAM}`);
  };

  socket.onmessage = (event) => handleMessage(event.data);

  socket.onclose = () => {
    state.status = "reconnecting";
    broadcast();
    scheduleReconnect();
  };

  socket.onerror = () => {
    /* hata sonrası onclose tetiklenir */
  };
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    retryMs = Math.min(retryMs * 2, 30000);
    connectUpstream();
  }, retryMs);
}

function handleMessage(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return; // bozuk mesajı yoksay
  }
  if (!Array.isArray(data)) return;

  const next = [];
  for (const item of data) {
    const ask = Number(item.Ask);
    const bid = Number(item.Bid);
    if (!Number.isFinite(ask) || !Number.isFinite(bid)) continue;

    const prev = prevAsk.get(item.Code);
    let change = 0;
    if (prev !== undefined && prev !== 0 && ask !== prev) {
      // Sitenin kullandığı formül: (1 - eski / yeni) * 100
      change = Number(((1 - prev / ask) * 100).toFixed(2));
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

  rawPrices = next;
  applySettings();
  state.lastUpdate = new Date().toISOString();
  broadcast();
}

// ---------------------------------------------------------------------------
// SSE
// ---------------------------------------------------------------------------

function snapshotJson() {
  return JSON.stringify(state);
}

function broadcast() {
  const message = `event: prices\ndata: ${snapshotJson()}\n\n`;
  for (const res of clients) {
    try {
      res.write(message);
    } catch {
      clients.delete(res);
    }
  }
}

// SSE bağlantılarını canlı tut
setInterval(() => {
  for (const res of clients) {
    try {
      res.write(": ping\n\n");
    } catch {
      clients.delete(res);
    }
  }
}, 15000).unref();

// ---------------------------------------------------------------------------
// HTTP yardımcıları
// ---------------------------------------------------------------------------

function sendJson(res, body, statusCode = 200, options = {}) {
  const { cors = true, headers = {} } = options;
  const responseHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  };
  if (cors) responseHeaders["Access-Control-Allow-Origin"] = "*";

  res.writeHead(statusCode, responseHeaders);
  res.end(JSON.stringify(body));
}

function redirect(res, location) {
  res.writeHead(303, {
    Location: location,
    "Cache-Control": "no-store",
  });
  res.end();
}

async function readJsonBody(req, limit = 100_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("İstek gövdesi çok büyük");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function csvEscape(value) {
  const s = String(value ?? "");
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function decimal(n, digits) {
  return Number(n).toFixed(digits).replace(".", ",");
}

function sendCsv(res) {
  const header = ["Zaman", "Kategori", "Kod", "Açıklama", "Alış", "Satış", "Değişim %"];
  const rows = state.prices.map((p) => [
    state.lastUpdate ?? "",
    p.category,
    p.code,
    p.description,
    decimal(p.bid, 4),
    decimal(p.ask, 4),
    decimal(p.change, 2),
  ]);
  const body =
    "\uFEFF" +
    [header, ...rows].map((row) => row.map(csvEscape).join(";")).join("\r\n") +
    "\r\n";

  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="sahap-fiyat.csv"',
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

async function serveStatic(res, pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative === "/") relative = "/index.html";

  const filePath = normalize(join(PUBLIC_DIR, relative));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const content = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(content);
  } catch {
    res.writeHead(404).end("Bulunamadı");
  }
}

// ---------------------------------------------------------------------------
// Sunucu
// ---------------------------------------------------------------------------

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (pathname === "/api/settings") {
    sendJson(res, settings);
    return;
  }

  if (pathname === "/api/prices" || pathname === "/api/prices.json") {
    sendJson(res, state);
    return;
  }

  if (pathname === "/api/prices.csv") {
    sendCsv(res);
    return;
  }

  if (pathname === "/api/stream") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
      "X-Accel-Buffering": "no",
    });
    res.write(`event: prices\ndata: ${snapshotJson()}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }

  if (pathname === "/api/admin/login") {
    if (req.method !== "POST") {
      sendJson(
        res,
        { ok: false, error: "Yalnızca POST desteklenir" },
        405,
        { cors: false }
      );
      return;
    }

    const ip = clientIp(req);
    const retryAfter = getLoginRetryAfter(ip);
    if (retryAfter > 0) {
      sendJson(
        res,
        { ok: false, error: "Çok fazla hatalı deneme. Lütfen biraz bekleyin." },
        429,
        { cors: false, headers: { "Retry-After": String(retryAfter) } }
      );
      return;
    }

    let body;
    try {
      body = await readJsonBody(req, 10_000);
    } catch {
      sendJson(res, { ok: false, error: "Geçersiz istek" }, 400, { cors: false });
      return;
    }

    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const valid =
      ADMIN_LOGIN_ENABLED &&
      (secureEqual(username, ADMIN_USER) & secureEqual(password, ADMIN_PASSWORD));

    if (!valid) {
      recordLoginFailure(ip);
      sendJson(
        res,
        { ok: false, error: "Kullanıcı adı veya şifre hatalı" },
        401,
        { cors: false }
      );
      return;
    }

    loginFailures.delete(ip);
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, Date.now() + SESSION_TTL_MS);

    sendJson(
      res,
      { ok: true, username: ADMIN_USER },
      200,
      { cors: false, headers: { "Set-Cookie": sessionCookie(token) } }
    );
    return;
  }

  if (pathname === "/api/admin/logout") {
    if (req.method !== "POST") {
      sendJson(
        res,
        { ok: false, error: "Yalnızca POST desteklenir" },
        405,
        { cors: false }
      );
      return;
    }

    const token = getSessionToken(req);
    if (token) sessions.delete(token);

    sendJson(
      res,
      { ok: true },
      200,
      { cors: false, headers: { "Set-Cookie": expiredSessionCookie() } }
    );
    return;
  }

  if (pathname === "/api/admin/session") {
    const authenticated = isAuthenticated(req);
    sendJson(
      res,
      { authenticated, username: authenticated ? ADMIN_USER : null },
      200,
      { cors: false }
    );
    return;
  }

  if (pathname === "/api/admin/config") {
    if (!getSessionToken(req)) {
      sendJson(res, { ok: false, error: "Oturum gerekli" }, 401, { cors: false });
      return;
    }

    if (req.method === "GET") {
      sendJson(res, settings, 200, { cors: false });
      return;
    }

    if (req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        const nextSettings = sanitizeSettings(body);

        // Önce diske yaz; başarısız olursa bellekteki ayarlar bozulmasın.
        await writeFile(SETTINGS_FILE, JSON.stringify(nextSettings, null, 2), "utf8");
        settings = nextSettings;
        applySettings();
        broadcast();
        sendJson(res, { ok: true, settings }, 200, { cors: false });
      } catch {
        sendJson(res, { ok: false, error: "Geçersiz istek" }, 400, { cors: false });
      }
      return;
    }

    sendJson(
      res,
      { ok: false, error: "Desteklenmeyen metot" },
      405,
      { cors: false }
    );
    return;
  }

  const adminLoginPath = pathname === "/admin/login" || pathname === "/admin/login/";
  const adminPath = pathname === "/admin" || pathname === "/admin/";

  if (adminLoginPath) {
    if (isAuthenticated(req)) {
      redirect(res, "/admin");
    } else {
      await serveStatic(res, "/login.html");
    }
    return;
  }

  if (adminPath) {
    if (isAuthenticated(req)) {
      await serveStatic(res, "/admin.html");
    } else {
      await serveStatic(res, "/login.html");
    }
    return;
  }

  if (pathname === "/admin.html") {
    redirect(res, "/admin");
    return;
  }

  if (pathname === "/login.html") {
    if (isAuthenticated(req)) {
      redirect(res, "/admin");
    } else {
      await serveStatic(res, "/login.html");
    }
    return;
  }

  await serveStatic(res, pathname);
});

server.listen(PORT, () => {
  console.log(`Fiyat ekranı : http://localhost:${PORT}`);
  console.log(`Admin paneli : http://localhost:${PORT}/admin (giriş korumalı)`);
  console.log(`JSON         : http://localhost:${PORT}/api/prices`);
  console.log(`CSV          : http://localhost:${PORT}/api/prices.csv`);
});

connectUpstream();

// Düzgün kapanış
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    console.log("\nKapatılıyor...");
    try {
      socket?.close();
    } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  });
}
