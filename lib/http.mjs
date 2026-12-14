// Vercel fonksiyonları için küçük HTTP yardımcıları.

export function sendJson(res, body, statusCode = 200, headers = {}) {
  const responseHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  };

  res.writeHead(statusCode, responseHeaders);
  res.end(JSON.stringify(body));
}

export function sendHtml(res, html, statusCode = 200, headers = {}) {
  res.writeHead(statusCode, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    ...headers,
  });
  res.end(html);
}

export function redirect(res, location, statusCode = 303) {
  res.writeHead(statusCode, {
    Location: location,
    "Cache-Control": "no-store",
  });
  res.end();
}

export async function readJsonBody(req, limit = 100_000) {
  // Vercel bazı durumlarda JSON gövdesini kendisi ayrıştırır.
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }

  if (typeof req.body === "string") {
    const text = req.body.trim();
    return text ? JSON.parse(text) : {};
  }

  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("İstek gövdesi çok büyük");
    chunks.push(chunk);
  }

  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : {};
}

export function methodNotAllowed(res, allow = "GET") {
  sendJson(
    res,
    { ok: false, error: "Desteklenmeyen metot" },
    405,
    { Allow: allow }
  );
}

export function requireMethod(req, res, allow = "GET") {
  if (req.method === allow) return true;
  methodNotAllowed(res, allow);
  return false;
}
