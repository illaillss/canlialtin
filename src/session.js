// İmzalı, sunucu tarafında durum gerektirmeyen yönetim oturumu.
// Node 'crypto' yerine Web Crypto kullanır.

export const SESSION_COOKIE = "seyhmus_admin";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const MAX_AGE_SECONDS = Math.floor(SESSION_TTL_MS / 1000);
const encoder = new TextEncoder();
const keyCache = new Map();

function sessionSecret(env) {
  return env?.SESSION_SECRET || env?.ADMIN_PASSWORD || "";
}

function base64urlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlDecode(value) {
  const text = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = text + "=".repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encodeJson(value) {
  return base64urlEncode(encoder.encode(JSON.stringify(value)));
}

async function hmacKey(secret) {
  if (!keyCache.has(secret)) {
    keyCache.set(
      secret,
      crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
      )
    );
  }

  return keyCache.get(secret);
}

async function sign(env, value) {
  const secret = sessionSecret(env);
  if (!secret) throw new Error("Oturum anahtarı tanımlı değil");

  const key = await hmacKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(value)
  );

  return base64urlEncode(new Uint8Array(signature));
}

export async function createSessionToken(env, username) {
  const payload = encodeJson({
    u: String(username),
    exp: Date.now() + SESSION_TTL_MS,
  });

  return `${payload}.${await sign(env, payload)}`;
}

export async function verifySessionToken(env, token) {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const secret = sessionSecret(env);
  if (!payload || !signature || !secret) return null;

  try {
    const key = await hmacKey(secret);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64urlDecode(signature),
      encoder.encode(payload)
    );

    if (!valid) return null;

    const data = JSON.parse(
      new TextDecoder().decode(base64urlDecode(payload))
    );

    if (!data || typeof data.u !== "string" || typeof data.exp !== "number") {
      return null;
    }
    if (data.exp <= Date.now()) return null;

    return data;
  } catch {
    return null;
  }
}

export function parseCookies(request) {
  const result = {};
  const header = request?.headers?.get("cookie");
  if (!header) return result;

  for (const part of String(header).split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;

    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) result[name] = value;
  }

  return result;
}

export async function getSession(env, request) {
  return verifySessionToken(env, parseCookies(request)[SESSION_COOKIE]);
}

export async function isAuthenticated(env, request) {
  return Boolean(await getSession(env, request));
}

function isSecureRequest(request) {
  try {
    if (new URL(request.url).protocol === "https:") return true;
  } catch {
    // URL ayrıştırılamazsa başlık kontrolüne geç.
  }

  return request.headers.get("x-forwarded-proto") === "https";
}

export function sessionCookie(token, request) {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${MAX_AGE_SECONDS}`,
    isSecureRequest(request) ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function expiredSessionCookie(request) {
  return [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    isSecureRequest(request) ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clientIp(request) {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp) return cfIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  return request.headers.get("x-real-ip") || "unknown";
}

export async function secureEqual(a, b) {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(a))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(b))),
  ]);

  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);

  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }

  return diff === 0;
}
