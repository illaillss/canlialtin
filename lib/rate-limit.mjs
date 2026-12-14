// Giriş denemesi sınırı. Vercel'de örnekler arasında paylaşmak için Blob,
// Blob'a ulaşılamazsa aynı örnek içinde bellek kullanılır.

import { createHash } from "node:crypto";
import { del, get, put } from "@vercel/blob";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 8;
const BLOCK_MS = 5 * 60 * 1000;

const memory = new Map();

function environmentName() {
  const env = String(process.env.VERCEL_ENV || "").toLowerCase();
  if (env === "production" || env === "preview") return env;
  return "development";
}

function recordPath(ip) {
  const hash = createHash("sha256").update(String(ip)).digest("hex");
  return `login-failures/${environmentName()}/${hash}.json`;
}

function hasBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

async function readRecord(ip) {
  if (hasBlob()) {
    try {
      const result = await get(recordPath(ip), {
        access: "private",
        useCache: false,
      });

      if (result && result.statusCode === 200) {
        const data = await new Response(result.stream).json();
        if (data && typeof data === "object") {
          memory.set(ip, data);
          return data;
        }
      }
    } catch (error) {
      console.error("[rate-limit] Blob okunamadı:", error?.message || error);
    }
  }

  return memory.get(ip) || null;
}

async function writeRecord(ip, record) {
  memory.set(ip, record);

  if (!hasBlob()) return;

  try {
    await put(recordPath(ip), JSON.stringify(record), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
  } catch (error) {
    console.error("[rate-limit] Blob yazılamadı:", error?.message || error);
  }
}

export async function getLoginRetryAfter(ip) {
  const record = await readRecord(ip);
  if (!record) return 0;

  const now = Date.now();
  const blockedUntil = Number(record.blockedUntil) || 0;
  const startedAt = Number(record.startedAt) || 0;

  if (blockedUntil > now) {
    return Math.ceil((blockedUntil - now) / 1000);
  }

  if (blockedUntil && blockedUntil <= now) {
    memory.delete(ip);
    if (hasBlob()) {
      await del(recordPath(ip)).catch(() => {});
    }
    return 0;
  }

  if (startedAt && now - startedAt > WINDOW_MS) {
    memory.delete(ip);
    if (hasBlob()) {
      await del(recordPath(ip)).catch(() => {});
    }
    return 0;
  }

  return 0;
}

export async function recordLoginFailure(ip) {
  const now = Date.now();
  const current = await readRecord(ip);

  const expired =
    !current ||
    (Number(current.startedAt) || 0) === 0 ||
    now - Number(current.startedAt) > WINDOW_MS ||
    (Number(current.blockedUntil) || 0) > 0 &&
      Number(current.blockedUntil) <= now;

  const record = expired
    ? { count: 0, startedAt: now, blockedUntil: 0 }
    : {
        count: Number(current.count) || 0,
        startedAt: Number(current.startedAt) || now,
        blockedUntil: Number(current.blockedUntil) || 0,
      };

  record.count += 1;

  if (record.count >= MAX_FAILURES) {
    record.blockedUntil = now + BLOCK_MS;
  }

  await writeRecord(ip, record);
  return record;
}

export async function clearLoginFailures(ip) {
  memory.delete(ip);

  if (!hasBlob()) return;

  try {
    await del(recordPath(ip));
  } catch {
    // Kayıt zaten yoksa sorun değil.
  }
}
