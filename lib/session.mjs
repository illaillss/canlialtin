// İmzalı, sunucu tarafında durum gerektirmeyen yönetim oturumu.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "sahap_admin";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const MAX_AGE_SECONDS = Math.floor(SESSION_TTL_MS / 1000);

function sessionSecret() {
  const secret = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD;
  if (!secret) {
    throw new Error(
      "Oturum anahtarı tanımlı değil: SESSION_SECRET veya ADMIN_PASSWORD gerekli."
    );
  }
  return secret;
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function sign(value) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function createSessionToken(username) {
  const payload = base64url(
    JSON.stringify({
      u: String(username),
      exp: Date.now() + SESSION_TTL_MS,
    })
  );

  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  if (!payload || !signature) return null;

  const expected = sign(payload);
  const givenBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  if (
    givenBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(givenBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || typeof data.u !== "string" || typeof data.exp !== "number") {
      return null;
    }
    if (data.exp <= Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const result = {};
  const header = req.headers?.cookie;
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

export function getSession(req) {
  return verifySessionToken(parseCookies(req)[SESSION_COOKIE]);
}

export function isAuthenticated(req) {
  return Boolean(getSession(req));
}

function isSecureRequest(req) {
  return req.headers?.["x-forwarded-proto"] === "https";
}

export function sessionCookie(token, req) {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${MAX_AGE_SECONDS}`,
    isSecureRequest(req) ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function expiredSessionCookie(req) {
  return [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    isSecureRequest(req) ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clientIp(req) {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  return (
    req.headers?.["x-real-ip"] ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

export function secureEqual(a, b) {
  const hashA = createHash("sha256").update(String(a)).digest();
  const hashB = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}
