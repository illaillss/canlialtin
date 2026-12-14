import { loginHtml } from "../lib/pages.generated.mjs";
import { redirect, sendHtml, sendJson } from "../lib/http.mjs";
import { isAuthenticated } from "../lib/session.mjs";

export default function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(
      res,
      { ok: false, error: "Desteklenmeyen metot" },
      405,
      { Allow: "GET, HEAD" }
    );
    return;
  }

  if (isAuthenticated(req)) {
    redirect(res, "/admin");
    return;
  }

  sendHtml(res, loginHtml);
}
