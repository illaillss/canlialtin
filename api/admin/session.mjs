import { sendJson, requireMethod } from "../../lib/http.mjs";
import { getSession } from "../../lib/session.mjs";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;

  const session = getSession(req);
  const authenticated = Boolean(session);

  sendJson(res, {
    authenticated,
    username: authenticated ? session.u : null,
  });
}
