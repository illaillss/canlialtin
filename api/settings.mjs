import { sendJson, requireMethod } from "../lib/http.mjs";
import { readSettings } from "../lib/settings.mjs";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;

  const settings = await readSettings({ fresh: true });

  sendJson(res, settings, 200, {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
}
