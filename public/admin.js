/* Yönetim paneli – ekran başlığı, ürün adları/dipnotları, has alış/satış ayarı, 22 Ayar Bilezik çarpanları ve TL bazlı kârlar */

const els = {
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  clock: document.getElementById("clock"),
  lastUpdate: document.getElementById("lastUpdate"),
  saveBadge: document.getElementById("saveBadge"),
  save: document.getElementById("saveSettings"),
  screenTitle: document.getElementById("screenTitle"),
  hasBidOffset: document.getElementById("hasBidOffset"),
  hasAskOffset: document.getElementById("hasAskOffset"),
  hasCurrentBid: document.getElementById("hasCurrentBid"),
  hasCurrentAsk: document.getElementById("hasCurrentAsk"),
  hasNewBid: document.getElementById("hasNewBid"),
  hasNewAsk: document.getElementById("hasNewAsk"),
  hasReset: document.getElementById("hasReset"),
  bilezikBidMultiplier: document.getElementById("bilezikBidMultiplier"),
  bilezikAskMultiplier: document.getElementById("bilezikAskMultiplier"),
  bilezikBidBase: document.getElementById("bilezikBidBase"),
  bilezikAskBase: document.getElementById("bilezikAskBase"),
  bilezikBidFactor: document.getElementById("bilezikBidFactor"),
  bilezikAskFactor: document.getElementById("bilezikAskFactor"),
  bilezikBidNew: document.getElementById("bilezikBidNew"),
  bilezikAskNew: document.getElementById("bilezikAskNew"),
  contactPhone: document.getElementById("contactPhone"),
  contactInstagram: document.getElementById("contactInstagram"),
  contactX: document.getElementById("contactX"),
  contactMaps: document.getElementById("contactMaps"),
  announcement: document.getElementById("announcement"),
  logout: document.getElementById("logout"),
  panels: document.getElementById("adminPanels"),
};

const priceFmt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

const CATEGORY_TITLES = {
  KUYUMCU: "KUYUMCU",
  "GRAM ALTIN": "GRAM ALTIN",
  DOVIZ: "DÖVİZ",
  ZIYNET: "ZİYNET",
  PARITE: "PARİTE",
  PERAKENDE: "PERAKENDE",
};

const PRODUCT_NAMES = {
  GAUTRY: "Has Altın (GAU/TRY)",
  BILEZIK22: "22 AYAR BİLEZİK",
  CEYREK: "Çeyrek Altın",
  YARIM: "Yarım Altın",
  TUM: "Tam Altın",
  ATA: "Ata Altın",
  "2.5'LUKTL": "2,5'luk Altın",
  "35LIKLIRATL": "35'lik Liralık Altın",
  "ATA5'LITL": "Beşli Ata Altın",
  GUMUS: "Gümüş",
  "1GR22K": "1 Gram 22 Ayar",
  "1GR24K": "1 Gram 24 Ayar",
  "2.5GR24K": "2,5 Gram 24 Ayar",
  "5GR24K": "5 Gram 24 Ayar",
  "10GR24K": "10 Gram 24 Ayar",
  "20GR24K": "20 Gram 24 Ayar",
  "50GR24K": "50 Gram 24 Ayar",
  "100GR24K": "100 Gram 24 Ayar",
};

const HAS_CODE = "GAUTRY";
const BILEZIK_CODE = "BILEZIK22";
const DEFAULT_BILEZIK_BID_MULTIPLIER = 0.908;
const DEFAULT_BILEZIK_ASK_MULTIPLIER = 0.93;
const FOOTNOTE_MAX_LENGTH = 120;
const MULTIPLIER_MAX = 1000;

let snapshot = { status: "connecting", title: "FİYAT EKRANI", lastUpdate: null, prices: [] };
let prices = [];
let settings = {
  title: "FİYAT EKRANI",
  announcement: "",
  phone: "",
  instagram: "",
  x: "",
  maps: "",
  hasBidOffset: 0,
  hasAskOffset: 0,
  margins: {},
  names: {},
  bilezik: {
    bidMultiplier: DEFAULT_BILEZIK_BID_MULTIPLIER,
    askMultiplier: DEFAULT_BILEZIK_ASK_MULTIPLIER,
  },
  footnotes: {},
};
let lastSignature = "";
let saveInFlight = false;
let dirty = false;
let savedSettings = null;
let settingsRevision = 0;
const refs = new Map(); // code -> DOM referansları

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

function redirectToLogin() {
  window.location.replace("/admin/login");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function defaultProductName(code) {
  return PRODUCT_NAMES[code] || code;
}

function productName(code) {
  return settings.names[code] || defaultProductName(code);
}

function copyFootnotes(input) {
  const footnotes = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return footnotes;
  }

  for (const [code, value] of Object.entries(input)) {
    if (typeof value === "string" && value.trim()) {
      footnotes[code] = value;
    }
  }

  return footnotes;
}

function normalizeMultiplier(value, fallback) {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim().replace(",", ".");
  if (!text) return fallback;

  const n = Number(text);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MULTIPLIER_MAX, Math.max(0, n));
}

function copyBilezik(value) {
  const source = value && typeof value === "object" ? value : {};
  return {
    bidMultiplier: normalizeMultiplier(
      source.bidMultiplier,
      DEFAULT_BILEZIK_BID_MULTIPLIER
    ),
    askMultiplier: normalizeMultiplier(
      source.askMultiplier,
      DEFAULT_BILEZIK_ASK_MULTIPLIER
    ),
  };
}

function copySettings(value) {
  return {
    title: value.title,
    announcement: value.announcement || "",
    phone: value.phone || "",
    instagram: value.instagram || "",
    x: value.x || "",
    maps: value.maps || "",
    hasBidOffset: Number(value.hasBidOffset) || 0,
    hasAskOffset: Number(value.hasAskOffset) || 0,
    margins: JSON.parse(JSON.stringify(value.margins || {})),
    names: { ...(value.names || {}) },
    bilezik: copyBilezik(value.bilezik),
    footnotes: copyFootnotes(value.footnotes),
  };
}

function formatTime(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function getMargin(code) {
  return settings.margins[code] || { bidTL: 0, askTL: 0 };
}

function parseAmount(value, { signed = false } = {}) {
  const n = Number(String(value).replace(",", "."));
  if (!Number.isFinite(n)) return 0;
  if (signed) return Math.min(100000, Math.max(-100000, n));
  return Math.min(1000000, Math.max(0, n));
}

function amountValue(amount) {
  return amount === 0 ? "" : String(amount);
}

function parseMultiplierInput(value, fallback) {
  const text = String(value ?? "").trim().replace(",", ".");
  if (!text) return 0;

  const n = Number(text);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MULTIPLIER_MAX, Math.max(0, n));
}

function multiplierValue(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";

  const [intPart, decPart = ""] = n.toFixed(4).split(".");
  const trimmed = decPart.replace(/0+$/, "");
  return `${intPart}.${trimmed.padEnd(3, "0")}`;
}

function formatMultiplier(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("tr-TR", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 4,
  });
}

function sanitizeFootnoteInput(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .slice(0, FOOTNOTE_MAX_LENGTH);
}

function hasBidAdjustmentFor(code) {
  return code === HAS_CODE ? settings.hasBidOffset : 0;
}

function hasAskAdjustmentFor(code) {
  return code === HAS_CODE ? settings.hasAskOffset : 0;
}

function applyServerSettings(data) {
  if (!data) return;
  settings = {
    title: data.title || "FİYAT EKRANI",
    announcement: data.announcement || "",
    phone: data.phone || "",
    instagram: data.instagram || "",
    x: data.x || "",
    maps: data.maps || "",
    hasBidOffset: Number(data.hasBidOffset ?? data.hasOffset) || 0,
    hasAskOffset: Number(data.hasAskOffset ?? data.hasOffset) || 0,
    margins: data.margins || {},
    names: data.names || {},
    bilezik: copyBilezik(data.bilezik),
    footnotes: copyFootnotes(data.footnotes),
  };
}

// ---------------------------------------------------------------------------
// Saat
// ---------------------------------------------------------------------------

function tickClock() {
  els.clock.textContent = new Date().toLocaleTimeString("tr-TR", { hour12: false });
}
tickClock();
setInterval(tickClock, 1000);

// ---------------------------------------------------------------------------
// Durum
// ---------------------------------------------------------------------------

function renderStatus() {
  let text = "Bağlanıyor…";
  let cls = "";

  if (snapshot.status === "connected") {
    text = "Canlı";
    cls = "connected";
  } else if (snapshot.status === "reconnecting") {
    text = "Veri akışı yeniden bağlanıyor…";
    cls = "reconnecting";
  }

  els.statusText.textContent = text;
  els.statusDot.className = `dot ${cls}`;
  els.lastUpdate.textContent = formatTime(snapshot.lastUpdate);
}

// ---------------------------------------------------------------------------
// Satırlar
// ---------------------------------------------------------------------------

function rowHtml(p) {
  const m = getMargin(p.code);
  const isSynthetic = p.code === BILEZIK_CODE;
  const hasSteps = p.code === HAS_CODE;
  const footnote = settings.footnotes[p.code] || "";
  const priceButton = (side, step) => `
    <button
      class="step mini"
      type="button"
      data-price-step="${step}"
      data-price-side="${side}"
      aria-label="Has ${side === "bid" ? "alış" : "satış"} fiyatını ${Math.abs(step)} TL ${step < 0 ? "azalt" : "artır"}"
    >${step < 0 ? "−" : "+"}</button>`;

  const marketHtml = isSynthetic
    ? `<span class="pair"><em>Has alış</em><b data-raw="bid">—</b></span>
       <span class="pair"><em>Has satış</em><b data-raw="ask">—</b></span>`
    : `<span class="pair"><em>Piyasa alış</em><b data-raw="bid">—</b></span>
       <span class="pair"><em>Piyasa satış</em><b data-raw="ask">—</b></span>`;

  const fieldsHtml = isSynthetic
    ? `<label class="rate-field">
        <span class="rate-label">Alış çarpanı</span>
        <span class="pct">
          <input
            type="text"
            inputmode="decimal"
            autocomplete="off"
            spellcheck="false"
            placeholder="${DEFAULT_BILEZIK_BID_MULTIPLIER.toFixed(3)}"
            data-multiplier-side="bid"
            value="${escapeHtml(multiplierValue(settings.bilezik.bidMultiplier))}"
            aria-label="22 Ayar Bilezik alış çarpanı"
          />
          <i>×</i>
        </span>
      </label>

      <label class="rate-field">
        <span class="rate-label">Satış çarpanı</span>
        <span class="pct">
          <input
            type="text"
            inputmode="decimal"
            autocomplete="off"
            spellcheck="false"
            placeholder="${DEFAULT_BILEZIK_ASK_MULTIPLIER.toFixed(3)}"
            data-multiplier-side="ask"
            value="${escapeHtml(multiplierValue(settings.bilezik.askMultiplier))}"
            aria-label="22 Ayar Bilezik satış çarpanı"
          />
          <i>×</i>
        </span>
      </label>`
    : `<label class="rate-field">
        <span class="rate-label">Alış düşür</span>
        <span class="pct">
          <input
            type="number"
            min="0"
            step="1"
            inputmode="decimal"
            placeholder="0"
            data-code="${escapeHtml(p.code)}"
            data-side="bidTL"
            value="${amountValue(m.bidTL)}"
          />
          <i>₺</i>
        </span>
      </label>

      <label class="rate-field">
        <span class="rate-label">Satış yükselt</span>
        <span class="pct">
          <input
            type="number"
            min="0"
            step="1"
            inputmode="decimal"
            placeholder="0"
            data-code="${escapeHtml(p.code)}"
            data-side="askTL"
            value="${amountValue(m.askTL)}"
          />
          <i>₺</i>
        </span>
      </label>`;

  return `
    <div class="rate-row${isSynthetic ? " is-synthetic" : ""}" data-code="${escapeHtml(p.code)}">
      <div class="rate-product">
        <span class="name" data-name>${escapeHtml(productName(p.code))}</span>
        <span class="code">${escapeHtml(p.code)}</span>
        <label class="rate-name-field">
          <span class="rate-label">Ürün başlığı</span>
          <input
            class="rate-name-input"
            type="text"
            maxlength="40"
            autocomplete="off"
            spellcheck="false"
            data-name-input
            placeholder="${escapeHtml(defaultProductName(p.code))}"
            value="${escapeHtml(settings.names[p.code] || "")}"
            aria-label="${escapeHtml(defaultProductName(p.code))} için özel başlık"
          />
        </label>
        <label class="rate-footnote-field">
          <span class="rate-label">Dipnot (isteğe bağlı)</span>
          <textarea
            class="rate-footnote-input"
            rows="2"
            maxlength="${FOOTNOTE_MAX_LENGTH}"
            spellcheck="false"
            data-footnote-input
            placeholder="Ürün başlığının altında küçük yazı olarak görünür"
            aria-label="${escapeHtml(defaultProductName(p.code))} için dipnot"
          >${escapeHtml(footnote)}</textarea>
        </label>
      </div>

      <div class="rate-market">
        ${marketHtml}
      </div>

      ${fieldsHtml}

      <div class="rate-result">
        <span class="pair rate-result-line">
          <em>Yeni alış</em>
          ${hasSteps ? priceButton("bid", -1) : ""}
          <b data-new="bid">—</b>
          ${hasSteps ? priceButton("bid", 1) : ""}
        </span>
        <span class="pair rate-result-line">
          <em>Yeni satış</em>
          ${hasSteps ? priceButton("ask", -1) : ""}
          <b data-new="ask">—</b>
          ${hasSteps ? priceButton("ask", 1) : ""}
        </span>
      </div>
    </div>`;
}

function buildRows() {
  if (!prices.length) {
    els.panels.innerHTML = `<div class="empty">Fiyatlar yükleniyor…</div>`;
    return;
  }

  const signature = prices.map((p) => p.code).join("|");
  if (signature === lastSignature) return;
  lastSignature = signature;
  refs.clear();

  const categories = [];
  for (const p of prices) {
    if (!categories.includes(p.category)) categories.push(p.category);
  }

  let html = "";
  for (const category of categories) {
    const rows = prices.filter((p) => p.category === category);
    if (!rows.length) continue;

    html += `
      <section class="admin-cat">
        <div class="cat-head">
          <h2>${escapeHtml(CATEGORY_TITLES[category] || category)}</h2>
          <span class="count">${rows.length} ürün</span>
        </div>
        <div class="rate-list">
          ${rows.map(rowHtml).join("")}
        </div>
      </section>`;
  }

  els.panels.innerHTML = html;

  for (const row of els.panels.querySelectorAll(".rate-row")) {
    const code = row.dataset.code;
    const bidInput = row.querySelector('input[data-side="bidTL"]');
    const askInput = row.querySelector('input[data-side="askTL"]');
    const bidMultiplierInput = row.querySelector('input[data-multiplier-side="bid"]');
    const askMultiplierInput = row.querySelector('input[data-multiplier-side="ask"]');
    const nameInput = row.querySelector("[data-name-input]");
    const footnoteInput = row.querySelector("[data-footnote-input]");
    const name = row.querySelector("[data-name]");

    refs.set(code, {
      row,
      rawBid: row.querySelector('[data-raw="bid"]'),
      rawAsk: row.querySelector('[data-raw="ask"]'),
      newBid: row.querySelector('[data-new="bid"]'),
      newAsk: row.querySelector('[data-new="ask"]'),
      bidInput,
      askInput,
      bidMultiplierInput,
      askMultiplierInput,
      nameInput,
      footnoteInput,
      name,
    });

    nameInput.addEventListener("input", () => {
      const value = nameInput.value.replace(/[\u0000-\u001f]/g, "").slice(0, 40);
      const trimmed = value.trim();
      if (trimmed) {
        settings.names[code] = trimmed;
      } else {
        delete settings.names[code];
      }
      name.textContent = productName(code);
      markDirty();
    });

    footnoteInput.addEventListener("input", () => {
      const value = sanitizeFootnoteInput(footnoteInput.value);
      if (value.trim()) {
        settings.footnotes[code] = value;
      } else {
        delete settings.footnotes[code];
      }
      markDirty();
    });

    if (bidMultiplierInput && askMultiplierInput) {
      for (const input of [bidMultiplierInput, askMultiplierInput]) {
        input.addEventListener("input", () => {
          const side = input.dataset.multiplierSide === "ask" ? "ask" : "bid";
          setBilezikMultiplier(side, input.value, input);
        });
      }
    } else {
      for (const input of [bidInput, askInput]) {
        input.addEventListener("input", () => {
          const margin =
            settings.margins[code] || (settings.margins[code] = { bidTL: 0, askTL: 0 });
          margin[input.dataset.side] = parseAmount(input.value);
          updateRow(code);
          if (code === HAS_CODE) updateHasPreview();
          markDirty();
        });
      }
    }

    for (const button of row.querySelectorAll("[data-price-step]")) {
      button.addEventListener("click", () => {
        const side = button.dataset.priceSide === "ask" ? "ask" : "bid";
        const key = side === "bid" ? "hasBidOffset" : "hasAskOffset";
        const step = Number(button.dataset.priceStep) || 0;
        setHasOffset(side, (Number(settings[key]) || 0) + step);
      });
    }
  }

  for (const code of refs.keys()) updateRow(code);
  updateHasPreview();
}

function getHasFinalPrices() {
  const p = prices.find((item) => item.code === HAS_CODE);
  if (!p) return null;

  const rawBid = p.rawBid ?? p.bid;
  const rawAsk = p.rawAsk ?? p.ask;
  const m = getMargin(HAS_CODE);

  return {
    rawBid,
    rawAsk,
    bid: Math.max(
      0,
      rawBid + (Number(settings.hasBidOffset) || 0) - (Number(m.bidTL) || 0)
    ),
    ask: Math.max(
      0,
      rawAsk + (Number(settings.hasAskOffset) || 0) + (Number(m.askTL) || 0)
    ),
  };
}

function updateRow(code) {
  const ref = refs.get(code);
  const p = prices.find((item) => item.code === code);
  if (!ref || !p) return;

  if (code === BILEZIK_CODE) {
    const has = getHasFinalPrices();
    ref.name.textContent = productName(code);

    if (!has) {
      ref.rawBid.textContent = "—";
      ref.rawAsk.textContent = "—";
      ref.newBid.textContent = "—";
      ref.newAsk.textContent = "—";
      ref.row.classList.remove("has-margin");
      return;
    }

    const bidMultiplier = Number(settings.bilezik.bidMultiplier);
    const askMultiplier = Number(settings.bilezik.askMultiplier);
    const safeBidMultiplier = Number.isFinite(bidMultiplier) ? bidMultiplier : 0;
    const safeAskMultiplier = Number.isFinite(askMultiplier) ? askMultiplier : 0;

    ref.rawBid.textContent = priceFmt.format(has.bid);
    ref.rawAsk.textContent = priceFmt.format(has.ask);
    ref.newBid.textContent = priceFmt.format(Math.max(0, has.bid * safeBidMultiplier));
    ref.newAsk.textContent = priceFmt.format(Math.max(0, has.ask * safeAskMultiplier));
    ref.row.classList.toggle(
      "has-margin",
      bidMultiplier !== DEFAULT_BILEZIK_BID_MULTIPLIER ||
        askMultiplier !== DEFAULT_BILEZIK_ASK_MULTIPLIER
    );
    return;
  }

  const rawBid = p.rawBid ?? p.bid;
  const rawAsk = p.rawAsk ?? p.ask;
  const hasBidAdj = hasBidAdjustmentFor(code);
  const hasAskAdj = hasAskAdjustmentFor(code);
  const m = getMargin(code);
  const newBid = Math.max(0, rawBid + hasBidAdj - m.bidTL);
  const newAsk = Math.max(0, rawAsk + hasAskAdj + m.askTL);

  ref.name.textContent = productName(code);
  ref.rawBid.textContent = priceFmt.format(rawBid);
  ref.rawAsk.textContent = priceFmt.format(rawAsk);
  ref.newBid.textContent = priceFmt.format(newBid);
  ref.newAsk.textContent = priceFmt.format(newAsk);
  ref.row.classList.toggle(
    "has-margin",
    m.bidTL !== 0 || m.askTL !== 0 || hasBidAdj !== 0 || hasAskAdj !== 0
  );
}

function updateBilezikPreview() {
  if (!els.bilezikBidBase) return;

  const has = getHasFinalPrices();
  const bidMultiplier = Number(settings.bilezik.bidMultiplier);
  const askMultiplier = Number(settings.bilezik.askMultiplier);

  els.bilezikBidFactor.textContent = formatMultiplier(bidMultiplier);
  els.bilezikAskFactor.textContent = formatMultiplier(askMultiplier);

  if (!has) {
    els.bilezikBidBase.textContent = "—";
    els.bilezikAskBase.textContent = "—";
    els.bilezikBidNew.textContent = "—";
    els.bilezikAskNew.textContent = "—";
    return;
  }

  els.bilezikBidBase.textContent = priceFmt.format(has.bid);
  els.bilezikAskBase.textContent = priceFmt.format(has.ask);
  els.bilezikBidNew.textContent = priceFmt.format(
    Math.max(0, has.bid * (Number.isFinite(bidMultiplier) ? bidMultiplier : 0))
  );
  els.bilezikAskNew.textContent = priceFmt.format(
    Math.max(0, has.ask * (Number.isFinite(askMultiplier) ? askMultiplier : 0))
  );
}

function updateHasPreview() {
  const p = prices.find((item) => item.code === HAS_CODE);
  if (!p) {
    els.hasCurrentBid.textContent = "—";
    els.hasCurrentAsk.textContent = "—";
    els.hasNewBid.textContent = "—";
    els.hasNewAsk.textContent = "—";
    updateBilezikPreview();
    if (refs.has(BILEZIK_CODE)) updateRow(BILEZIK_CODE);
    return;
  }

  const rawBid = p.rawBid ?? p.bid;
  const rawAsk = p.rawAsk ?? p.ask;
  const m = getMargin(HAS_CODE);

  els.hasCurrentBid.textContent = priceFmt.format(rawBid);
  els.hasCurrentAsk.textContent = priceFmt.format(rawAsk);
  els.hasNewBid.textContent = priceFmt.format(
    Math.max(0, rawBid + settings.hasBidOffset - m.bidTL)
  );
  els.hasNewAsk.textContent = priceFmt.format(
    Math.max(0, rawAsk + settings.hasAskOffset + m.askTL)
  );

  updateBilezikPreview();
  if (refs.has(BILEZIK_CODE)) updateRow(BILEZIK_CODE);
}

function syncInputsFromSettings() {
  const active = document.activeElement;

  if (active !== els.screenTitle) {
    els.screenTitle.value = settings.title;
  }
  if (active !== els.contactPhone) {
    els.contactPhone.value = settings.phone || "";
  }
  if (active !== els.contactInstagram) {
    els.contactInstagram.value = settings.instagram || "";
  }
  if (active !== els.contactX) {
    els.contactX.value = settings.x || "";
  }
  if (active !== els.contactMaps) {
    els.contactMaps.value = settings.maps || "";
  }
  if (active !== els.announcement) {
    els.announcement.value = settings.announcement || "";
  }
  if (active !== els.hasBidOffset) {
    els.hasBidOffset.value = amountValue(settings.hasBidOffset);
  }
  if (active !== els.hasAskOffset) {
    els.hasAskOffset.value = amountValue(settings.hasAskOffset);
  }
  if (active !== els.bilezikBidMultiplier) {
    els.bilezikBidMultiplier.value = multiplierValue(settings.bilezik.bidMultiplier);
  }
  if (active !== els.bilezikAskMultiplier) {
    els.bilezikAskMultiplier.value = multiplierValue(settings.bilezik.askMultiplier);
  }

  for (const [code, ref] of refs) {
    const m = getMargin(code);
    if (ref.bidInput && active !== ref.bidInput) {
      ref.bidInput.value = amountValue(m.bidTL);
    }
    if (ref.askInput && active !== ref.askInput) {
      ref.askInput.value = amountValue(m.askTL);
    }
    if (ref.bidMultiplierInput && active !== ref.bidMultiplierInput) {
      ref.bidMultiplierInput.value = multiplierValue(settings.bilezik.bidMultiplier);
    }
    if (ref.askMultiplierInput && active !== ref.askMultiplierInput) {
      ref.askMultiplierInput.value = multiplierValue(settings.bilezik.askMultiplier);
    }
    if (active !== ref.nameInput) ref.nameInput.value = settings.names[code] || "";
    if (ref.footnoteInput && active !== ref.footnoteInput) {
      ref.footnoteInput.value = settings.footnotes[code] || "";
    }
    ref.name.textContent = productName(code);
  }
}

// ---------------------------------------------------------------------------
// Kaydetme
// ---------------------------------------------------------------------------

function setSaveState(state, text) {
  els.saveBadge.className = `save-badge ${state}`;
  els.saveBadge.textContent = text;
}

function updateSaveButton() {
  els.save.disabled = saveInFlight || !dirty;
}

function markDirty() {
  settingsRevision += 1;
  dirty = true;
  setSaveState("dirty", "Kaydedilmedi");
  updateSaveButton();
}

function cleanMargins() {
  const payload = {};
  for (const [code, m] of Object.entries(settings.margins)) {
    if (m.bidTL > 0 || m.askTL > 0) {
      payload[code] = { bidTL: m.bidTL, askTL: m.askTL };
    }
  }
  return payload;
}

function cleanNames() {
  const payload = {};
  for (const [code, name] of Object.entries(settings.names)) {
    const value = String(name)
      .replace(/[\u0000-\u001f]/g, "")
      .trim()
      .slice(0, 40);
    if (value) payload[code] = value;
  }
  return payload;
}

function cleanFootnotes() {
  const payload = {};
  for (const [code, note] of Object.entries(settings.footnotes)) {
    const value = String(note ?? "")
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, FOOTNOTE_MAX_LENGTH)
      .trim();
    if (value) payload[code] = value;
  }
  return payload;
}

function cleanBilezik() {
  return copyBilezik(settings.bilezik);
}

async function saveSettings() {
  if (saveInFlight || !dirty) return;

  saveInFlight = true;
  updateSaveButton();
  setSaveState("saving", "Kaydediliyor…");

  const revisionAtSave = settingsRevision;
  const previousSettings = savedSettings
    ? copySettings(savedSettings)
    : copySettings(SeyhmusFeed.getSettings());
  const payload = {
    title: settings.title,
    announcement: settings.announcement || "",
    phone: settings.phone || "",
    instagram: settings.instagram || "",
    x: settings.x || "",
    maps: settings.maps || "",
    hasBidOffset: settings.hasBidOffset,
    hasAskOffset: settings.hasAskOffset,
    margins: cleanMargins(),
    names: cleanNames(),
    bilezik: cleanBilezik(),
    footnotes: cleanFootnotes(),
  };

  // Kaydet'e basıldığı an aynı tarayıcıdaki sekmelere yayınla.
  // Sunucu kaydı arka planda tamamlanır.
  SeyhmusFeed.updateSettings(payload, { broadcast: true });

  try {
    const res = await fetch("/api/admin/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.status === 401) {
      redirectToLogin();
      return;
    }
    if (!res.ok) throw new Error("Kayıt başarısız");

    const data = await res.json();
    const serverSettings = data.settings;
    savedSettings = copySettings(serverSettings);
    SeyhmusFeed.updateSettings(serverSettings, { broadcast: true });

    // Kullanıcı kayıt sürerken yazmaya devam ettiyse sunucunun eski cevabıyla
    // yeni girdileri ezme; değişiklikler kaydedilmemiş olarak kalır.
    if (revisionAtSave === settingsRevision) {
      applyServerSettings(serverSettings);
      syncInputsFromSettings();
      updateHasPreview();
      for (const code of refs.keys()) updateRow(code);
      dirty = false;
      setSaveState("saved", "Kaydedildi ✓");
    } else {
      setSaveState("dirty", "Kaydedilmedi");
    }
  } catch {
    // Sunucu kaydı başarısızsa ekranda kalan geçici değerleri geri al.
    SeyhmusFeed.updateSettings(previousSettings, { broadcast: true });
    if (revisionAtSave === settingsRevision) {
      applyServerSettings(previousSettings);
      syncInputsFromSettings();
      updateHasPreview();
      for (const code of refs.keys()) updateRow(code);
    }
    setSaveState("error", "Kaydedilemedi — tekrar deneyin");
  } finally {
    saveInFlight = false;
    updateSaveButton();
  }
}

els.save.addEventListener("click", saveSettings);

// ---------------------------------------------------------------------------
// Fiyat akışı
// ---------------------------------------------------------------------------

function updatePrices(list) {
  prices = list;
  buildRows();
  for (const code of refs.keys()) updateRow(code);
  updateHasPreview();
  renderStatus();
}

function connectStream() {
  SeyhmusFeed.subscribe((next) => {
    snapshot = next;
    updatePrices(snapshot.prices || []);
  });
}

// ---------------------------------------------------------------------------
// Ekran başlığı
// ---------------------------------------------------------------------------

els.screenTitle.addEventListener("input", () => {
  settings.title = els.screenTitle.value;
  markDirty();
});

els.contactPhone.addEventListener("input", () => {
  settings.phone = els.contactPhone.value;
  markDirty();
});

els.contactInstagram.addEventListener("input", () => {
  settings.instagram = els.contactInstagram.value;
  markDirty();
});

els.contactX.addEventListener("input", () => {
  settings.x = els.contactX.value;
  markDirty();
});

els.contactMaps.addEventListener("input", () => {
  settings.maps = els.contactMaps.value;
  markDirty();
});

els.announcement.addEventListener("input", () => {
  settings.announcement = els.announcement.value;
  markDirty();
});

// ---------------------------------------------------------------------------
// Has alış / satış ayarı
// ---------------------------------------------------------------------------

function setHasOffset(side, value) {
  const isBid = side === "bid";
  const key = isBid ? "hasBidOffset" : "hasAskOffset";
  const input = isBid ? els.hasBidOffset : els.hasAskOffset;

  settings[key] = parseAmount(value, { signed: true });
  input.value = amountValue(settings[key]);
  updateHasPreview();
  if (refs.has(HAS_CODE)) updateRow(HAS_CODE);
  markDirty();
}

function onHasInput(side) {
  const isBid = side === "bid";
  const key = isBid ? "hasBidOffset" : "hasAskOffset";
  const input = isBid ? els.hasBidOffset : els.hasAskOffset;

  settings[key] = parseAmount(input.value, { signed: true });
  updateHasPreview();
  if (refs.has(HAS_CODE)) updateRow(HAS_CODE);
  markDirty();
}

els.hasBidOffset.addEventListener("input", () => onHasInput("bid"));
els.hasAskOffset.addEventListener("input", () => onHasInput("ask"));

for (const button of document.querySelectorAll(".step[data-has-side]")) {
  button.addEventListener("click", () => {
    const side = button.dataset.hasSide === "ask" ? "ask" : "bid";
    const step = Number(button.dataset.step) || 0;
    const key = side === "bid" ? "hasBidOffset" : "hasAskOffset";
    setHasOffset(side, settings[key] + step);
  });
}

els.hasReset.addEventListener("click", () => {
  setHasOffset("bid", 0);
  setHasOffset("ask", 0);
});

// ---------------------------------------------------------------------------
// 22 Ayar Bilezik çarpanları
// ---------------------------------------------------------------------------

function syncMultiplierInputs(sourceInput = null) {
  const bidValue = multiplierValue(settings.bilezik.bidMultiplier);
  const askValue = multiplierValue(settings.bilezik.askMultiplier);

  if (els.bilezikBidMultiplier !== sourceInput) {
    els.bilezikBidMultiplier.value = bidValue;
  }
  if (els.bilezikAskMultiplier !== sourceInput) {
    els.bilezikAskMultiplier.value = askValue;
  }

  const ref = refs.get(BILEZIK_CODE);
  if (ref?.bidMultiplierInput && ref.bidMultiplierInput !== sourceInput) {
    ref.bidMultiplierInput.value = bidValue;
  }
  if (ref?.askMultiplierInput && ref.askMultiplierInput !== sourceInput) {
    ref.askMultiplierInput.value = askValue;
  }
}

function setBilezikMultiplier(side, value, sourceInput = null) {
  const key = side === "ask" ? "askMultiplier" : "bidMultiplier";
  const fallback =
    key === "askMultiplier"
      ? DEFAULT_BILEZIK_ASK_MULTIPLIER
      : DEFAULT_BILEZIK_BID_MULTIPLIER;

  settings.bilezik[key] = parseMultiplierInput(
    value,
    settings.bilezik[key] ?? fallback
  );
  syncMultiplierInputs(sourceInput);
  updateBilezikPreview();
  if (refs.has(BILEZIK_CODE)) updateRow(BILEZIK_CODE);
  markDirty();
}

els.bilezikBidMultiplier.addEventListener("input", () => {
  setBilezikMultiplier(
    "bid",
    els.bilezikBidMultiplier.value,
    els.bilezikBidMultiplier
  );
});

els.bilezikAskMultiplier.addEventListener("input", () => {
  setBilezikMultiplier(
    "ask",
    els.bilezikAskMultiplier.value,
    els.bilezikAskMultiplier
  );
});

// ---------------------------------------------------------------------------
// Çıkış
// ---------------------------------------------------------------------------

els.logout.addEventListener("click", async () => {
  els.logout.disabled = true;
  try {
    await fetch("/api/admin/logout", { method: "POST" });
  } catch {
    // Oturum zaten kapanmış olabilir; yine de giriş ekranına dön.
  }
  window.location.replace("/admin/login");
});

// ---------------------------------------------------------------------------
// Başlangıç
// ---------------------------------------------------------------------------

async function loadConfig() {
  try {
    const res = await fetch("/api/admin/config", { cache: "no-store" });

    if (res.status === 401) {
      redirectToLogin();
      return;
    }
    if (!res.ok) throw new Error("Ayarlar yüklenemedi");

    const data = await res.json();
    applyServerSettings(data);
    savedSettings = copySettings(settings);
    SeyhmusFeed.updateSettings(data);
    syncInputsFromSettings();
    updateHasPreview();
    for (const code of refs.keys()) updateRow(code);
    dirty = false;
    setSaveState("", "Hazır");
    updateSaveButton();
  } catch {
    setSaveState("error", "Ayarlar yüklenemedi");
    updateSaveButton();
  }
}

loadConfig();
connectStream();
renderStatus();
