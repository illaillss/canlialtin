// Worker API yanıtları için küçük HTTP yardımcıları.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...BASE_HEADERS,
      ...headers,
    },
  });
}

export function text(body, status = 200, headers = {}) {
  return new Response(String(body), {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...BASE_HEADERS,
      ...headers,
    },
  });
}

export function redirect(location, status = 303) {
  return new Response(null, {
    status,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
    },
  });
}

export function methodNotAllowed(allow) {
  return json(
    { ok: false, error: "Desteklenmeyen metot" },
    405,
    { Allow: allow }
  );
}

export function corsPreflight() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export async function readJson(request, limit = 100_000) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > limit) {
    throw new HttpError(413, "İstek çok büyük");
  }

  let raw;
  try {
    raw = await request.text();
  } catch {
    throw new HttpError(400, "Geçersiz istek");
  }

  if (raw.length > limit) {
    throw new HttpError(413, "İstek çok büyük");
  }
  if (!raw.trim()) {
    throw new HttpError(400, "Geçersiz istek");
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Geçersiz istek");
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpError(400, "Geçersiz istek");
  }

  return data;
}

export function errorResponse(error) {
  if (error instanceof HttpError) {
    return json({ ok: false, error: error.message }, error.status);
  }

  console.error("[worker] beklenmeyen hata:", error?.stack || error);
  return json({ ok: false, error: "Sunucu hatası" }, 500);
}
