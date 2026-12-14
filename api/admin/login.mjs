import { readJsonBody, sendJson, requireMethod } from "../../lib/http.mjs";
import {
  clearLoginFailures,
  getLoginRetryAfter,
  recordLoginFailure,
} from "../../lib/rate-limit.mjs";
import {
  clientIp,
  createSessionToken,
  secureEqual,
  sessionCookie,
} from "../../lib/session.mjs";

const ADMIN_USER = process.env.ADMIN_USER || "";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const ADMIN_LOGIN_ENABLED = Boolean(ADMIN_USER && ADMIN_PASSWORD);

export default async function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;

  const ip = clientIp(req);
  const retryAfter = await getLoginRetryAfter(ip);

  if (retryAfter > 0) {
    sendJson(
      res,
      { ok: false, error: "Çok fazla hatalı deneme. Lütfen biraz bekleyin." },
      429,
      { "Retry-After": String(retryAfter) }
    );
    return;
  }

  let body;

  try {
    body = await readJsonBody(req, 10_000);
  } catch {
    sendJson(res, { ok: false, error: "Geçersiz istek" }, 400);
    return;
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  const valid =
    ADMIN_LOGIN_ENABLED &&
    (secureEqual(username, ADMIN_USER) & secureEqual(password, ADMIN_PASSWORD));

  if (!valid) {
    await recordLoginFailure(ip);
    sendJson(
      res,
      { ok: false, error: "Kullanıcı adı veya şifre hatalı" },
      401
    );
    return;
  }

  await clearLoginFailures(ip);

  const token = createSessionToken(ADMIN_USER);

  sendJson(
    res,
    { ok: true, username: ADMIN_USER },
    200,
    { "Set-Cookie": sessionCookie(token, req) }
  );
}
