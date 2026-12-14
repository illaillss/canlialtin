import { sendJson, requireMethod } from "../../lib/http.mjs";
import { expiredSessionCookie } from "../../lib/session.mjs";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;

  sendJson(res, { ok: true }, 200, {
    "Set-Cookie": expiredSessionCookie(req),
  });
}
