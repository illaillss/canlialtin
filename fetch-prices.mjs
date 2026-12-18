#!/usr/bin/env node
/**
 * Şeyhmus Kuyumcu fiyatlarını WebSocket'ten çeken komut satırı aracı.
 *
 * Kullanım:
 *   node fetch-prices.mjs                  Tek seferlik JSON çıktısı (stdout)
 *   node fetch-prices.mjs --out veri.json  JSON'u dosyaya yaz
 *   node fetch-prices.mjs --watch          Her güncellemeyi CSV'ye ekle (veri/ klasörü)
 *   node fetch-prices.mjs --watch --out benim.csv
 *
 * Excel notu: CSV dosyası ; ayraçlı ve BOM'ludur, Türkçe Excel'de
 * doğrudan açılır. Ondalık ayracı virgüldür.
 */

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const UPSTREAM =
  process.env.UPSTREAM_URL || "wss://sslsocket.aifanet.com/5.250.255.173/14002";

const args = process.argv.slice(2);
const watch = args.includes("--watch") || args.includes("-w");
const outIndex = args.indexOf("--out");
const outArg = outIndex !== -1 ? args[outIndex + 1] : null;

const HEADER = ["Zaman", "Kategori", "Kod", "Açıklama", "Alış", "Satış", "Değişim %"];
const prevAsk = new Map();

function csvEscape(value) {
  const s = String(value ?? "");
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function decimal(n, digits) {
  return Number(n).toFixed(digits).replace(".", ",");
}

function todayFile() {
  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
  return join("veri", `fiyatlar-${ymd}.csv`);
}

let csvPath = outArg || todayFile();
let csvReady = false;

async function ensureCsv() {
  if (csvReady) return;
  await mkdir(dirname(csvPath), { recursive: true });

  let exists = true;
  try {
    const content = await readFile(csvPath, "utf8");
    exists = content.length > 0;
  } catch {
    exists = false;
  }

  if (!exists) {
    await writeFile(csvPath, "\uFEFF" + HEADER.join(";") + "\r\n", "utf8");
  }
  csvReady = true;
}

function normalize(data) {
  const now = new Date().toISOString();
  const rows = [];

  for (const item of data) {
    const ask = Number(item.Ask);
    const bid = Number(item.Bid);
    if (!Number.isFinite(ask) || !Number.isFinite(bid)) continue;

    const prev = prevAsk.get(item.Code);
    let change = 0;
    if (prev !== undefined && prev !== 0 && ask !== prev) {
      change = Number(((1 - prev / ask) * 100).toFixed(2));
    }
    prevAsk.set(item.Code, ask);

    rows.push({
      time: item.Time || now,
      category: item.Category || "",
      code: item.Code,
      description: item.Description || "",
      bid,
      ask,
      change,
    });
  }
  return rows;
}

function printTable(rows) {
  const pad = (v, n) => String(v).padEnd(n);
  const padL = (v, n) => String(v).padStart(n);
  console.log(
    pad("KATEGORİ", 12) + pad("KOD", 14) + padL("ALIŞ", 14) + padL("SATIŞ", 14) + padL("DEĞİŞİM", 10)
  );
  console.log("-".repeat(64));
  for (const r of rows) {
    console.log(
      pad(r.category, 12) +
        pad(r.code, 14) +
        padL(r.bid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }), 14) +
        padL(r.ask.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }), 14) +
        padL(`%${r.change.toFixed(2)}`, 10)
    );
  }
}

let finished = false;

function connect() {
  const ws = new WebSocket(UPSTREAM);

  ws.onmessage = async (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!Array.isArray(data)) return;

    const rows = normalize(data);

    if (!watch) {
      if (outArg) {
        await writeFile(outArg, JSON.stringify(rows, null, 2), "utf8");
        console.log(`Yazıldı: ${outArg} (${rows.length} kayıt)`);
      } else {
        console.log(JSON.stringify(rows, null, 2));
      }
      finished = true;
      ws.close();
      process.exit(0);
    }

    await ensureCsv();
    const lines = rows
      .map((r) =>
        [r.time, r.category, r.code, r.description, decimal(r.bid, 4), decimal(r.ask, 4), decimal(r.change, 2)]
          .map(csvEscape)
          .join(";")
      )
      .join("\r\n");
    await appendFile(csvPath, lines + "\r\n", "utf8");

    const clock = new Date().toLocaleTimeString("tr-TR", { hour12: false });
    console.log(`[${clock}] ${rows.length} fiyat kaydedildi -> ${csvPath}`);
  };

  ws.onerror = () => {
    if (!finished) console.error("WebSocket hatası, yeniden deneniyor...");
  };

  ws.onclose = () => {
    if (watch) {
      console.error("Bağlantı kapandı, 5 sn sonra yeniden bağlanılıyor...");
      setTimeout(connect, 5000);
    } else if (!finished) {
      console.error("Bağlantı kurulamadı.");
      process.exit(1);
    }
  };
}

if (watch) {
  console.log(`Canlı izleme başladı. CSV: ${csvPath}`);
  console.log("Durdurmak için Ctrl+C.\n");
}

connect();

setTimeout(() => {
  if (!watch && !finished) {
    console.error("Zaman aşımı: 20 saniye içinde veri gelmedi.");
    process.exit(1);
  }
}, 20000);
