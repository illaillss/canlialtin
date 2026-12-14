// Giriş denemesi sınırı: Workers KV + aynı isolate içinde bellek yedeği.

const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 8;
const BLOCK_MS = 5 * 60 * 1000;
const TTL_SECONDS = 900;

const memory = new Map();
const encoder = new TextEncoder();

async function recordKey(ip) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(String(ip))
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return `login-failures/${hex}`;
}

function kv(env) {
  return env?.AYARLAR_KV || null;
}

async function readRecord(env, ip) {
  const store = kv(env);

  if (store) {
    try {
      const data = await store.get(await recordKey(ip), { type: "json" });

      if (data && typeof data === "object") {
        memory.set(ip, data);
        return data;
      }
    } catch (error) {
      console.error("[rate-limit] KV okunamadı:", error?.message || error);
    }
  }

  return memory.get(ip) || null;
}

async function writeRecord(env, ip, record) {
  memory.set(ip, record);

  const store = kv(env);
  if (!store) return;

  try {
    await store.put(await recordKey(ip), JSON.stringify(record), {
      expirationTtl: TTL_SECONDS,
    });
  } catch (error) {
    console.error("[rate-limit] KV yazılamadı:", error?.message || error);
  }
}

async function deleteRecord(env, ip) {
  memory.delete(ip);

  const store = kv(env);
  if (!store) return;

  try {
    await store.delete(await recordKey(ip));
  } catch {
    // Kayıt zaten yoksa sorun değil.
  }
}

export async function getLoginRetryAfter(env, ip) {
  const record = await readRecord(env, ip);
  if (!record) return 0;

  const now = Date.now();
  const blockedUntil = Number(record.blockedUntil) || 0;
  const startedAt = Number(record.startedAt) || 0;

  if (blockedUntil > now) {
    return Math.ceil((blockedUntil - now) / 1000);
  }

  if (blockedUntil && blockedUntil <= now) {
    await deleteRecord(env, ip);
    return 0;
  }

  if (startedAt && now - startedAt > WINDOW_MS) {
    await deleteRecord(env, ip);
    return 0;
  }

  return 0;
}

export async function recordLoginFailure(env, ip) {
  const now = Date.now();
  const current = await readRecord(env, ip);

  const expired =
    !current ||
    (Number(current.startedAt) || 0) === 0 ||
    now - Number(current.startedAt) > WINDOW_MS ||
    ((Number(current.blockedUntil) || 0) > 0 &&
      Number(current.blockedUntil) <= now);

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

  await writeRecord(env, ip, record);
  return record;
}

export async function clearLoginFailures(env, ip) {
  await deleteRecord(env, ip);
}
