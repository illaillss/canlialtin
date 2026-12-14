import { readJsonBody, sendJson } from "../../lib/http.mjs";
import { getSession } from "../../lib/session.mjs";
import { readSettings, writeSettings } from "../../lib/settings.mjs";

export default async function handler(req, res) {
  if (!getSession(req)) {
    sendJson(res, { ok: false, error: "Oturum gerekli" }, 401);
    return;
  }

  if (req.method === "GET") {
    const settings = await readSettings({ fresh: true });
    sendJson(res, settings);
    return;
  }

  if (req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      const settings = await writeSettings(body);
      sendJson(res, { ok: true, settings });
    } catch (error) {
      console.error("[admin/config] Kaydedilemedi:", error?.message || error);
      sendJson(
        res,
        { ok: false, error: "Ayarlar kaydedilemedi. Lütfen tekrar deneyin." },
        500
      );
    }
    return;
  }

  sendJson(
    res,
    { ok: false, error: "Desteklenmeyen metot" },
    405,
    { Allow: "GET, POST" }
  );
}
