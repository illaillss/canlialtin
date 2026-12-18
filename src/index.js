// Cloudflare Worker girişi.
//
// Statik dosyalar public/ altından env.ASSETS ile, API rotaları ve
// oturum korumalı yönetim sayfaları bu Worker tarafından sunulur.
// Ayarlar ve kâr oranları güçlü tutarlı SettingsStore Durable Object'inde
// saklanır; Workers KV yedek/geri dönüş katmanı olarak kullanılır.

import {
  corsPreflight,
  errorResponse,
  json,
  methodNotAllowed,
  readJson,
  redirect,
  text,
} from "./http.js";
import { buildCsv, buildSnapshot, fetchRawPrices, upstreamUrl } from "./feed.js";
import {
  clearLoginFailures,
  getLoginRetryAfter,
  recordLoginFailure,
} from "./rate-limit.js";
import {
  clientIp,
  createSessionToken,
  expiredSessionCookie,
  getSession,
  secureEqual,
  sessionCookie,
} from "./session.js";
import { SettingsStore } from "./settings-store.js";
import {
  getRates,
  getSettings,
  getSettingsStoreStub,
  saveRates,
  saveSettings as persistSettings,
} from "./store.js";

export { SettingsStore };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = normalizePath(url.pathname);

    try {
      if (path === "/ws") {
        return await handleWebSocket(request, env);
      }

      if (path === "/ws-settings") {
        return await handleSettingsWebSocket(request, env);
      }

      if (path.startsWith("/api/")) {
        return await handleApi(request, env, path);
      }

      return await handlePage(request, env, path);
    } catch (error) {
      return errorResponse(error);
    }
  },
};

// ---------------------------------------------------------------------------
// WebSocket aktarımı
// ---------------------------------------------------------------------------
//
// Tarayıcı doğrudan upstream sunucuya bağlanmaz; kendi Worker'ımızdaki /ws
// ucuna bağlanır. Worker upstream'e yeni bir bağlantı açar ve istemcinin IP,
// Origin, çerez gibi hiçbir bilgisini aktarmaz. Böylece upstream tarafı
// ziyaretçilerin kimliğini ve site adresini görmez (yalnızca Cloudflare
// üzerinden gelen bir bağlantı görür). Akış tek yönlüdür: istemciden gelen
// mesajlar upstream'e iletilmez.

function upstreamFetchUrl(env) {
  const url = new URL(upstreamUrl(env));

  if (url.protocol === "wss:") url.protocol = "https:";
  else if (url.protocol === "ws:") url.protocol = "http:";

  return url.toString();
}

function closeQuietly(socket, code = 1000) {
  if (!socket) return;

  try {
    if (socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CONNECTING) {
      return;
    }
    if (socket.readyState === WebSocket.OPEN) {
      socket.close(code);
    }
  } catch {
    try {
      socket.close();
    } catch {
      // Bağlantı zaten kapanmış olabilir.
    }
  }
}

async function handleWebSocket(request, env) {
  if (request.method.toUpperCase() !== "GET") {
    return text("Yalnızca GET desteklenir", 405, { Allow: "GET" });
  }

  const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
  if (upgrade !== "websocket") {
    return text("WebSocket yükseltmesi gerekli", 426, {
      Upgrade: "websocket",
    });
  }

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstreamFetchUrl(env), {
      headers: { Upgrade: "websocket" },
    });
  } catch (error) {
    console.error("[ws] Upstream bağlanamadı:", error?.message || error);
    return text("Fiyat akışına bağlanılamadı", 502);
  }

  const upstream = upstreamResponse.webSocket;
  if (!upstream) {
    return text("Fiyat akışına bağlanılamadı", 502);
  }

  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];

  server.accept();
  upstream.accept();

  upstream.addEventListener("message", (event) => {
    try {
      if (server.readyState === WebSocket.OPEN) {
        server.send(event.data);
      }
    } catch {
      closeQuietly(server, 1011);
    }
  });

  upstream.addEventListener("close", (event) => {
    const code =
      Number.isInteger(event.code) &&
      event.code >= 1000 &&
      event.code < 5000 &&
      ![1004, 1005, 1006, 1015].includes(event.code)
        ? event.code
        : 1000;
    closeQuietly(server, code);
  });

  upstream.addEventListener("error", () => {
    closeQuietly(server, 1011);
  });

  server.addEventListener("close", () => {
    closeQuietly(upstream, 1000);
  });

  server.addEventListener("error", () => {
    closeQuietly(upstream, 1011);
  });

  return new Response(null, {
    status: 101,
    webSocket: client,
  });
}

async function handleSettingsWebSocket(request, env) {
  if (request.method.toUpperCase() !== "GET") {
    return text("Yalnızca GET desteklenir", 405, { Allow: "GET" });
  }

  const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
  if (upgrade !== "websocket") {
    return text("WebSocket yükseltmesi gerekli", 426, {
      Upgrade: "websocket",
    });
  }

  const stub = getSettingsStoreStub(env);
  if (!stub) {
    return text("Ayar akışı yapılandırılmamış", 503);
  }

  return stub.fetch(request);
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

async function handleApi(request, env, path) {
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") return corsPreflight();

  if (path === "/api/settings" || path === "/api/ayarlar") {
    if (method === "GET") {
      const settings = await getSettings(env);
      return json(settings, 200, { "Access-Control-Allow-Origin": "*" });
    }

    if (path === "/api/ayarlar" && method === "POST") {
      const session = await getSession(env, request);
      if (!session) {
        return json({ ok: false, error: "Oturum gerekli" }, 401);
      }

      return saveSettings(request, env);
    }

    return methodNotAllowed(path === "/api/ayarlar" ? "GET, POST" : "GET");
  }

  if (path === "/api/prices" || path === "/api/prices.json") {
    if (method !== "GET") return methodNotAllowed("GET");

    const settings = await getSettings(env);
    let raw = [];

    try {
      raw = await fetchRawPrices(env);
    } catch (error) {
      console.error("[prices] Upstream alınamadı:", error?.message || error);
    }

    return json(buildSnapshot(raw, settings), 200, {
      "Access-Control-Allow-Origin": "*",
    });
  }

  if (path === "/api/prices.csv") {
    if (method !== "GET") return methodNotAllowed("GET");

    const settings = await getSettings(env);
    let raw = [];

    try {
      raw = await fetchRawPrices(env);
    } catch (error) {
      console.error("[csv] Upstream alınamadı:", error?.message || error);
    }

    const snapshot = buildSnapshot(raw, settings);

    return new Response("\uFEFF" + buildCsv(snapshot), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="seyhmus-fiyat.csv"',
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (path === "/api/kar-oranlari") {
    if (method === "GET") {
      const rates = await getRates(env);
      return json(rates, 200, { "Access-Control-Allow-Origin": "*" });
    }

    if (method === "POST") {
      const session = await getSession(env, request);
      if (!session) {
        return json({ ok: false, error: "Oturum gerekli" }, 401);
      }

      let body;
      try {
        body = await readJson(request);
      } catch (error) {
        return errorResponse(error);
      }

      try {
        const input =
          body.margins && typeof body.margins === "object"
            ? body.margins
            : body;
        const result = await saveRates(env, input);

        return json({ ok: true, ...result });
      } catch (error) {
        console.error(
          "[kar-oranlari] Kaydedilemedi:",
          error?.message || error
        );
        return json(
          {
            ok: false,
            error: "Kâr oranları kaydedilemedi. Lütfen tekrar deneyin.",
          },
          500
        );
      }
    }

    return methodNotAllowed("GET, POST");
  }

  if (path === "/api/admin/login") {
    if (method !== "POST") return methodNotAllowed("POST");

    const ip = clientIp(request);
    const retryAfter = await getLoginRetryAfter(env, ip);

    if (retryAfter > 0) {
      return json(
        {
          ok: false,
          error: "Çok fazla hatalı deneme. Lütfen biraz bekleyin.",
        },
        429,
        { "Retry-After": String(retryAfter) }
      );
    }

    let body;
    try {
      body = await readJson(request, 10_000);
    } catch (error) {
      return errorResponse(error);
    }

    const username =
      typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    const adminUser = env.ADMIN_USER || "";
    const adminPassword = env.ADMIN_PASSWORD || "";

    if (!adminUser || !adminPassword) {
      return json(
        {
          ok: false,
          error:
            "Yönetim girişi yapılandırılmamış. ADMIN_USER ve ADMIN_PASSWORD tanımlayın.",
        },
        503
      );
    }

    // İki karşılaştırma da her zaman çalışsın.
    const userOk = await secureEqual(username, adminUser);
    const passwordOk = await secureEqual(password, adminPassword);

    if (!(userOk && passwordOk)) {
      await recordLoginFailure(env, ip);
      return json(
        { ok: false, error: "Kullanıcı adı veya şifre hatalı" },
        401
      );
    }

    await clearLoginFailures(env, ip);

    const token = await createSessionToken(env, adminUser);

    return json(
      { ok: true, username: adminUser },
      200,
      { "Set-Cookie": sessionCookie(token, request) }
    );
  }

  if (path === "/api/admin/logout") {
    if (method !== "POST") return methodNotAllowed("POST");

    return json(
      { ok: true },
      200,
      { "Set-Cookie": expiredSessionCookie(request) }
    );
  }

  if (path === "/api/admin/session") {
    if (method !== "GET") return methodNotAllowed("GET");

    const session = await getSession(env, request);

    return json({
      authenticated: Boolean(session),
      username: session ? session.u : null,
    });
  }

  if (path === "/api/admin/config") {
    const session = await getSession(env, request);
    if (!session) {
      return json({ ok: false, error: "Oturum gerekli" }, 401);
    }

    if (method === "GET") {
      return json(await getSettings(env));
    }

    if (method === "POST") {
      return saveSettings(request, env);
    }

    return methodNotAllowed("GET, POST");
  }

  if (path === "/api/stream") {
    if (method !== "GET") return methodNotAllowed("GET");

    return json(
      {
        ok: false,
        error:
          "Canlı akış tarayıcıda doğrudan upstream WebSocket üzerinden sağlanır.",
      },
      501
    );
  }

  return json({ ok: false, error: "Bulunamadı" }, 404);
}

async function saveSettings(request, env) {
  let body;

  try {
    body = await readJson(request);
  } catch (error) {
    return errorResponse(error);
  }

  try {
    const settings = await persistSettings(env, body);
    return json({ ok: true, settings });
  } catch (error) {
    console.error("[admin/config] Kaydedilemedi:", error?.message || error);
    return json(
      {
        ok: false,
        error: "Ayarlar kaydedilemedi. Lütfen tekrar deneyin.",
      },
      500
    );
  }
}

// ---------------------------------------------------------------------------
// Sayfalar ve statik dosyalar
// ---------------------------------------------------------------------------

async function handlePage(request, env, path) {
  const method = request.method.toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    return text("Yalnızca GET ve HEAD desteklenir", 405, {
      Allow: "GET, HEAD",
    });
  }

  const lower = path.toLowerCase();

  if (lower === "/admin") {
    const authenticated = Boolean(await getSession(env, request));

    return serveAsset(
      request,
      env,
      authenticated ? "/admin.html" : "/login.html",
      { cacheControl: "no-store", security: true }
    );
  }

  if (lower === "/admin/login") {
    const authenticated = Boolean(await getSession(env, request));
    if (authenticated) return redirect("/admin");

    return serveAsset(request, env, "/login.html", {
      cacheControl: "no-store",
      security: true,
    });
  }

  if (lower === "/admin.html") {
    return redirect("/admin");
  }

  if (lower === "/login" || lower === "/login.html") {
    const authenticated = Boolean(await getSession(env, request));
    if (authenticated) return redirect("/admin");

    return serveAsset(request, env, "/login.html", {
      cacheControl: "no-store",
      security: true,
    });
  }

  if (path === "/") {
    return serveAsset(request, env, "/index.html", {
      cacheControl: "no-cache",
    });
  }

  if (!env.ASSETS) {
    return text("Statik varlık deposu yapılandırılmamış", 500);
  }

  const response = await env.ASSETS.fetch(request);

  if (response.status === 404) {
    return text("Bulunamadı", 404);
  }

  return response;
}

async function serveAsset(
  request,
  env,
  assetPath,
  { cacheControl, security = false } = {}
) {
  if (!env.ASSETS) {
    return text("Statik varlık deposu yapılandırılmamış", 500);
  }

  const url = new URL(request.url);
  url.pathname = assetPath;
  url.search = "";

  const method = request.method.toUpperCase() === "HEAD" ? "HEAD" : "GET";
  const response = await env.ASSETS.fetch(
    new Request(url.toString(), { method })
  );

  if (!response.ok) {
    return text("Bulunamadı", 404);
  }

  const headers = new Headers(response.headers);

  if (cacheControl) headers.set("Cache-Control", cacheControl);
  headers.set("X-Content-Type-Options", "nosniff");

  if (security) {
    headers.set("X-Frame-Options", "DENY");
    headers.set("Referrer-Policy", "same-origin");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

function normalizePath(pathname) {
  let path = pathname;

  try {
    path = decodeURIComponent(path);
  } catch {
    // Geçersiz yüzde kodlaması varsa ham yolu kullan.
  }

  path = path
    .replace(/\\/g, "/")
    .replace(/[\u0000-\u001f\u007f]/g, "");

  const parts = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      parts.pop();
      continue;
    }
    parts.push(part);
  }

  const normalized = ("/" + parts.join("/")).replace(/[. ]+$/g, "");
  return normalized || "/";
}
