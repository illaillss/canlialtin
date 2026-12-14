import { requireMethod } from "../lib/http.mjs";
import { buildSnapshot, fetchRawPrices } from "../lib/feed.mjs";
import { readSettings } from "../lib/settings.mjs";

function csvEscape(value) {
  const text = String(value ?? "");
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function decimal(value, digits) {
  return Number(value).toFixed(digits).replace(".", ",");
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;

  const settings = await readSettings();
  let raw = [];

  try {
    raw = await fetchRawPrices();
  } catch (error) {
    console.error("[csv] Upstream alınamadı:", error?.message || error);
  }

  const snapshot = buildSnapshot(raw, settings);
  const header = [
    "Zaman",
    "Kategori",
    "Kod",
    "Açıklama",
    "Alış",
    "Satış",
    "Değişim %",
  ];

  const rows = snapshot.prices.map((price) => [
    snapshot.lastUpdate ?? "",
    price.category,
    price.code,
    price.description,
    decimal(price.bid, 4),
    decimal(price.ask, 4),
    decimal(price.change, 2),
  ]);

  const body =
    "\uFEFF" +
    [header, ...rows]
      .map((row) => row.map(csvEscape).join(";"))
      .join("\r\n") +
    "\r\n";

  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="sahap-fiyat.csv"',
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}
