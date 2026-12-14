import { adminHtml, loginHtml } from "../lib/pages.generated.mjs";
import { sendHtml, sendJson } from "../lib/http.mjs";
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

  sendHtml(res, isAuthenticated(req) ? adminHtml : loginHtml);
}
