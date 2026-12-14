import { sendJson, requireMethod } from "../lib/http.mjs";
import { buildSnapshot, fetchRawPrices } from "../lib/feed.mjs";
import { readSettings } from "../lib/settings.mjs";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;

  const settings = await readSettings();

  let raw = [];

  try {
    raw = await fetchRawPrices();
  } catch (error) {
    console.error("[prices] Upstream alınamadı:", error?.message || error);
  }

  sendJson(res, buildSnapshot(raw, settings), 200, {
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
}
