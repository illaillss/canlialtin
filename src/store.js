// Ayar ve kâr oranı işlemlerini güçlü tutarlı SettingsStore Durable
// Object'ine yönlendirir. Durable Object kullanılamazsa Workers KV
// yedeğine düşer.

import {
  readRates,
  readSettings,
  sanitizeMargins,
  sanitizeSettings,
  writeRates,
  writeSettings,
} from "./settings.js";

const STORE_ORIGIN = "https://settings-store.internal";

export function getSettingsStoreStub(env) {
  const namespace = env?.SETTINGS_STORE;
  if (!namespace) return null;

  const id = namespace.idFromName("global");

  try {
    return namespace.get(id, { locationHint: "weur" });
  } catch {
    return namespace.get(id);
  }
}

async function callStore(stub, path, { method = "GET", body } = {}) {
  const init = { method };

  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }

  const response = await stub.fetch(`${STORE_ORIGIN}${path}`, init);

  if (!response.ok) {
    let detail = "";
    try {
      detail = await response.text();
    } catch {
      // Yanıt gövdesi okunamadı.
    }
    throw new Error(
      `SettingsStore ${method} ${path} ${response.status}${
        detail ? `: ${detail.slice(0, 200)}` : ""
      }`
    );
  }

  return await response.json();
}

export async function getSettings(env) {
  const stub = getSettingsStoreStub(env);
  if (!stub) return readSettings(env);

  try {
    const data = await callStore(stub, "/settings");
    return sanitizeSettings(data);
  } catch (error) {
    console.error(
      "[store] Ayarlar Durable Object'ten okunamadı, KV yedeği kullanılıyor:",
      error?.message || error
    );
    return readSettings(env);
  }
}

export async function saveSettings(env, input) {
  const stub = getSettingsStoreStub(env);
  if (!stub) return writeSettings(env, input);

  try {
    const data = await callStore(stub, "/settings", {
      method: "POST",
      body: input,
    });
    return sanitizeSettings(data?.settings ?? data);
  } catch (error) {
    console.error(
      "[store] Ayarlar Durable Object'e yazılamadı, KV yedeği kullanılıyor:",
      error?.message || error
    );
    return writeSettings(env, input);
  }
}

export async function getRates(env) {
  const stub = getSettingsStoreStub(env);
  if (!stub) return readRates(env);

  try {
    const data = await callStore(stub, "/rates");
    return sanitizeMargins(data);
  } catch (error) {
    console.error(
      "[store] Kâr oranları Durable Object'ten okunamadı, KV yedeği kullanılıyor:",
      error?.message || error
    );
    return readRates(env);
  }
}

export async function saveRates(env, input) {
  const stub = getSettingsStoreStub(env);
  if (!stub) return writeRates(env, input);

  try {
    const data = await callStore(stub, "/rates", {
      method: "POST",
      body: { margins: input },
    });
    const rates = sanitizeMargins(data?.rates ?? input);
    const settings = sanitizeSettings(
      data?.settings ?? { ...(await getSettings(env)), margins: rates }
    );
    return { rates, settings };
  } catch (error) {
    console.error(
      "[store] Kâr oranları Durable Object'e yazılamadı, KV yedeği kullanılıyor:",
      error?.message || error
    );
    return writeRates(env, input);
  }
}
