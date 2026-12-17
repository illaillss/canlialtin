/* Şahap Kuyumcu fiyat ekranı – canlı istemci (SSE) */

const els = {
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  dateText: document.getElementById("dateText"),
  clock: document.getElementById("clock"),
  screenTitle: document.getElementById("screenTitle"),
  panels: document.getElementById("panels"),
  contactActions: document.getElementById("contactActions"),
  callAction: document.getElementById("callAction"),
  whatsappAction: document.getElementById("whatsappAction"),
  instagramAction: document.getElementById("instagramAction"),
  xAction: document.getElementById("xAction"),
  mapsAction: document.getElementById("mapsAction"),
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

/**
 * Feed'deki ürün kodlarının varsayılan Türkçe adları.
 * Yönetim panelinden özel ad girilirse o ad kullanılır.
 */
const PRODUCT_NAMES = {
  GAUTRY: { name: "Gram Altın (GAU/TRY)", short: "GAU/TRY" },
  CEYREK: { name: "Çeyrek Altın", short: "ÇEYREK" },
  YARIM: { name: "Yarım Altın", short: "YARIM" },
  TUM: { name: "Tam Altın", short: "TAM" },
  ATA: { name: "Ata Altın", short: "ATA" },
  "2.5'LUKTL": { name: "2,5'luk Altın", short: "2,5'LUK" },
  "35LIKLIRATL": { name: "35'lik Liralık Altın", short: "35'LİK" },
  "ATA5'LITL": { name: "Beşli Ata Altın", short: "5'Lİ ATA" },
  GUMUS: { name: "Gümüş", short: "GÜMÜŞ" },
  "1GR22K": { name: "1 Gram 22 Ayar", short: "1GR 22 AYAR" },
  "1GR24K": { name: "1 Gram 24 Ayar", short: "1GR 24 AYAR" },
  "2.5GR24K": { name: "2,5 Gram 24 Ayar", short: "2,5GR 24" },
  "5GR24K": { name: "5 Gram 24 Ayar", short: "5GR 24" },
  "10GR24K": { name: "10 Gram 24 Ayar", short: "10GR 24" },
  "20GR24K": { name: "20 Gram 24 Ayar", short: "20GR 24" },
  "50GR24K": { name: "50 Gram 24 Ayar", short: "50GR 24" },
  "100GR24K": { name: "100 Gram 24 Ayar", short: "100GR 24" },
};

let snapshot = {
  status: "connecting",
  title: "FİYAT EKRANI",
  phone: "",
  instagram: "",
  x: "",
  maps: "",
  names: {},
  prices: [],
};
let lastDateLabel = "";
let currentTitle = "";

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function productName(code) {
  return snapshot.names?.[code] || PRODUCT_NAMES[code]?.name || code;
}

// ---------------------------------------------------------------------------
// Saat ve tarih
// ---------------------------------------------------------------------------

function tickClock() {
  const now = new Date();
  els.clock.textContent = now.toLocaleTimeString("tr-TR", { hour12: false });

  const label = now.toLocaleDateString("tr-TR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  if (label !== lastDateLabel) {
    lastDateLabel = label;
    els.dateText.textContent =
      label.charAt(0).toLocaleUpperCase("tr-TR") + label.slice(1);
  }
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
}

// ---------------------------------------------------------------------------
// Paneller
// ---------------------------------------------------------------------------

function renderPanels() {
  const prices = snapshot.prices;

  if (!prices.length) {
    els.panels.innerHTML = `<div class="empty">Fiyatlar yükleniyor…</div>`;
    return;
  }

  const categories = [];
  for (const item of prices) {
    if (!categories.includes(item.category)) categories.push(item.category);
  }

  let html = "";

  for (const category of categories) {
    const rows = prices.filter((p) => p.category === category);
    if (!rows.length) continue;

    const title = CATEGORY_TITLES[category] || category;

    html += `
      <section class="panel">
        <div class="panel-head">
          <h2>${escapeHtml(title)}</h2>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">ÜRÜN</th>
              <th scope="col">ALIŞ</th>
              <th scope="col">SATIŞ</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((p) => {
                const flash = p.change > 0 ? "flash-up" : p.change < 0 ? "flash-down" : "";
                return `
                  <tr class="${flash}">
                    <td class="product">${escapeHtml(productName(p.code))}</td>
                    <td class="num">${priceFmt.format(p.bid)}</td>
                    <td class="num ask">${priceFmt.format(p.ask)}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </section>`;
  }

  els.panels.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Ekran başlığı
// ---------------------------------------------------------------------------

function renderTitle() {
  const title = String(snapshot.title || "FİYAT EKRANI").trim() || "FİYAT EKRANI";
  if (title === currentTitle) return;
  currentTitle = title;
  els.screenTitle.textContent = title;
  document.title = `${title} | Canlı Altın Fiyatları`;
}

// ---------------------------------------------------------------------------
// İletişim butonları (telefon numarası ayarlıysa)
// ---------------------------------------------------------------------------

function setContactAction(el, href) {
  if (!el) return false;

  if (!href) {
    el.hidden = true;
    el.removeAttribute("href");
    return false;
  }

  el.href = href;
  el.hidden = false;
  return true;
}

function renderContactActions() {
  if (!els.contactActions) return;

  const phone = String(snapshot.phone || "").replace(/\D/g, "").slice(0, 15);
  const instagram = String(snapshot.instagram || "");
  const x = String(snapshot.x || "");
  const maps = String(snapshot.maps || "");

  const hasCall = setContactAction(els.callAction, phone ? `tel:+${phone}` : "");
  const hasWhatsapp = setContactAction(
    els.whatsappAction,
    phone ? `https://wa.me/${phone}` : ""
  );
  const hasInstagram = setContactAction(els.instagramAction, instagram);
  const hasX = setContactAction(els.xAction, x);
  const hasMaps = setContactAction(els.mapsAction, maps);

  els.contactActions.hidden = !(
    hasCall ||
    hasWhatsapp ||
    hasInstagram ||
    hasX ||
    hasMaps
  );
}

// ---------------------------------------------------------------------------
// Genel render
// ---------------------------------------------------------------------------

function render() {
  renderTitle();
  renderStatus();
  renderContactActions();
  renderPanels();
}

// ---------------------------------------------------------------------------
// Canlı fiyat akışı
// ---------------------------------------------------------------------------

function connectStream() {
  SahapFeed.subscribe((next) => {
    snapshot = next;
    render();
  });
}

// ---------------------------------------------------------------------------
// Yönetim paneli kısayolu
// ---------------------------------------------------------------------------

document.addEventListener("keydown", (event) => {
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  ) {
    event.preventDefault();
    window.location.assign("/admin");
  }
});

// ---------------------------------------------------------------------------
// Başlangıç
// ---------------------------------------------------------------------------

connectStream();
renderStatus();
