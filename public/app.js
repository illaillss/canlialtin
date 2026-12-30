/* Şeyhmus Kuyumcu fiyat ekranı – canlı istemci (SSE) */

const els = {
  statusDot: document.getElementById("statusDot"),
  statusText: document.getElementById("statusText"),
  dateText: document.getElementById("dateText"),
  clock: document.getElementById("clock"),
  screenTitle: document.getElementById("screenTitle"),
  panels: document.getElementById("panels"),
  announcement: document.getElementById("announcement"),
  announcementViewport: document.getElementById("announcementViewport"),
  announcementTrack: document.getElementById("announcementTrack"),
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
const BILEZIK_CODE = "BILEZIK22";
const MOBILE_LAYOUT_QUERY = "(max-width: 720px)";

const PRODUCT_NAMES = {
  GAUTRY: { name: "Gram Altın (GAU/TRY)", short: "GAU/TRY" },
  BILEZIK22: { name: "22 AYAR BİLEZİK", short: "22 AYAR BİLEZİK" },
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
  announcement: "",
  phone: "",
  instagram: "",
  x: "",
  maps: "",
  names: {},
  footnotes: {},
  prices: [],
};
let lastDateLabel = "";
let currentTitle = "";
let clockDigits = [];

const mobileLayoutQuery =
  typeof window.matchMedia === "function"
    ? window.matchMedia(MOBILE_LAYOUT_QUERY)
    : null;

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

function productFootnote(code) {
  const note = snapshot.footnotes?.[code];
  return typeof note === "string" ? note.trim() : "";
}

function isMobileLayout() {
  return mobileLayoutQuery
    ? mobileLayoutQuery.matches
    : window.innerWidth <= 720;
}

// ---------------------------------------------------------------------------
// Mobil ekranı görünür alana tam sığdır
// ---------------------------------------------------------------------------
//
// Mobilde fiyat panelleri, duyuru ve dipnotlar eklenince içerik bazı ekran
// yüksekliklerinde görünür alanı birkaç piksel aşabiliyor. İçerik yüksekliği
// görünür alandan büyükse yalnızca o kadar küçültülür; sığdığında ölçek 1'de
// kalır. Ölçek body üzerindeki CSS zoom ile uygulanır, böylece genişlik ekranı
// tamamen doldurmaya devam eder.

const MOBILE_FIT_BOTTOM_GAP = 1;
const MOBILE_FIT_MIN_SCALE = 0.01;

function clearMobileFit() {
  document.body.style.removeProperty("--mobile-fit-scale");
}

function fitMobileScreen() {
  if (!isMobileLayout()) {
    clearMobileFit();
    return;
  }

  const panels = els.panels;
  const viewport = window.visualViewport;
  const viewportHeight =
    viewport && Math.abs((viewport.scale || 1) - 1) < 0.01
      ? viewport.height
      : window.innerHeight;

  if (!panels || !(viewportHeight > 0)) {
    clearMobileFit();
    return;
  }

  // Mobil ekran her zaman en üstten ve kaydırma olmadan görünür.
  if (window.scrollY) window.scrollTo(0, 0);

  // Doğal yüksekliği ölçmek için önce önceki ölçeği kaldır.
  clearMobileFit();

  const naturalBottom = panels.getBoundingClientRect().bottom;
  if (!(naturalBottom > 0) || naturalBottom <= viewportHeight) {
    return;
  }

  const targetHeight = Math.max(1, viewportHeight - MOBILE_FIT_BOTTOM_GAP);
  let scale = Math.floor((targetHeight / naturalBottom) * 10000) / 10000;
  scale = Math.max(MOBILE_FIT_MIN_SCALE, Math.min(1, scale));
  document.body.style.setProperty("--mobile-fit-scale", String(scale));

  // Alt piksel yuvarlamalarına karşı ölçeği son bir kez doğrula.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const fittedBottom = panels.getBoundingClientRect().bottom;
    if (fittedBottom <= viewportHeight - 0.5) break;

    const nextScale =
      Math.floor(((scale * targetHeight) / fittedBottom) * 10000) / 10000;
    if (!(nextScale >= MOBILE_FIT_MIN_SCALE) || nextScale >= scale) break;
    scale = nextScale;
    document.body.style.setProperty("--mobile-fit-scale", String(scale));
  }
}

// ---------------------------------------------------------------------------
// Saat ve tarih
// ---------------------------------------------------------------------------

// Saat her saniye değişirken genişliği sabit kalsın diye rakamlar ve iki
// nokta ayrı, sabit genişlikli hücrelerde gösterilir. Böylece saatin yanındaki
// iletişim butonları yatay olarak yerinden oynamaz.
function initClock() {
  if (!els.clock) return;

  const cells = [];
  for (let index = 0; index < 8; index += 1) {
    cells.push(
      index === 2 || index === 5
        ? '<span class="clock-sep">:</span>'
        : '<span class="clock-digit">-</span>'
    );
  }

  els.clock.innerHTML = cells.join("");
  clockDigits = Array.from(els.clock.querySelectorAll(".clock-digit"));
}

function tickClock() {
  const now = new Date();
  const time = now.toLocaleTimeString("tr-TR", { hour12: false });

  if (clockDigits.length === 6) {
    const parts = time.split(":");
    const digits = `${(parts[0] || "00").padStart(2, "0").slice(-2)}${(
      parts[1] || "00"
    )
      .padStart(2, "0")
      .slice(-2)}${(parts[2] || "00").padStart(2, "0").slice(-2)}`;

    for (let index = 0; index < 6; index += 1) {
      if (clockDigits[index].textContent !== digits[index]) {
        clockDigits[index].textContent = digits[index];
      }
    }
  } else if (els.clock) {
    els.clock.textContent = time;
  }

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

initClock();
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

  const mobile = isMobileLayout();
  const bilezik = prices.find((p) => p.code === BILEZIK_CODE) || null;
  const desktopTarget =
    bilezik && categories.includes("GRAM ALTIN") ? "GRAM ALTIN" : null;

  let html = "";

  for (const category of categories) {
    let rows = prices.filter((p) => p.category === category);

    // Masaüstünde 22 Ayar Bilezik, GRAM ALTIN bölümünün en üstüne taşınır.
    // Mobilde akıştaki yeri korunur: HAS ALTIN ile ÇEYREK arasında.
    if (!mobile && bilezik && desktopTarget) {
      rows = rows.filter((p) => p.code !== BILEZIK_CODE);
      if (category === desktopTarget) rows = [bilezik, ...rows];
    }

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
                const note = productFootnote(p.code);
                const noteHtml = note
                  ? `<span class="product-note">${escapeHtml(note)}</span>`
                  : "";
                return `
                  <tr class="${flash}">
                    <td class="product"><span class="product-name">${escapeHtml(productName(p.code))}</span>${noteHtml}</td>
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

if (mobileLayoutQuery) {
  const handleLayoutChange = () => {
    renderPanels();
    fitMobileScreen();
  };
  if (typeof mobileLayoutQuery.addEventListener === "function") {
    mobileLayoutQuery.addEventListener("change", handleLayoutChange);
  } else if (typeof mobileLayoutQuery.addListener === "function") {
    mobileLayoutQuery.addListener(handleLayoutChange);
  }
}

// ---------------------------------------------------------------------------
// Kayan duyuru şeridi
// ---------------------------------------------------------------------------
//
// Duyuru metni fiyat panellerinin üstünde sağdan sola akar. Kesintisiz döngü
// için şerit iki özdeş yarımdan oluşur; animasyon toplam genişliğin yarısı
// kadar (-%50) kaydırılır. Metin boşsa şerit tamamen gizlenir ve düzen normal
// ekranla birebir aynı kalır.

const ANNOUNCEMENT_SPEED_DESKTOP = 52; // görsel px/sn
const ANNOUNCEMENT_SPEED_MOBILE = 42;

let currentAnnouncement = "";
let announcementResizeTimer = null;

function announcementSpeed() {
  return window.matchMedia("(max-width: 720px)").matches
    ? ANNOUNCEMENT_SPEED_MOBILE
    : ANNOUNCEMENT_SPEED_DESKTOP;
}

function announcementGroupHtml(hidden) {
  return `<span class="announcement-group"${
    hidden ? ' aria-hidden="true"' : ""
  }><span class="announcement-text">${escapeHtml(
    currentAnnouncement
  )}</span><span class="announcement-sep" aria-hidden="true">◆</span></span>`;
}

function layoutAnnouncement() {
  const { announcement, announcementViewport, announcementTrack } = els;
  if (!announcement || !announcementViewport || !announcementTrack) return;
  if (!currentAnnouncement) return;

  const track = announcementTrack;
  const viewport = announcementViewport;

  // Animasyonu durdurup tek grubun genişliğini ölç; şeridin ekranı kesintisiz
  // doldurması için her yarıya gereken kopya sayısını hesapla.
  track.style.animation = "none";
  track.style.removeProperty("--announcement-duration");
  track.innerHTML = announcementGroupHtml(false);

  const firstGroup = track.firstElementChild;
  const baseWidth = firstGroup ? firstGroup.getBoundingClientRect().width : 0;
  const viewportWidth = viewport.getBoundingClientRect().width;
  if (!(baseWidth > 0) || !(viewportWidth > 0)) {
    track.style.removeProperty("animation");
    return;
  }

  const copies = Math.max(1, Math.ceil((viewportWidth + 2) / baseWidth));

  let firstHalf = announcementGroupHtml(false);
  for (let index = 1; index < copies; index += 1) {
    firstHalf += announcementGroupHtml(true);
  }
  const secondHalf = announcementGroupHtml(true).repeat(copies);

  track.innerHTML =
    `<div class="announcement-half">${firstHalf}</div>` +
    `<div class="announcement-half" aria-hidden="true">${secondHalf}</div>`;

  const half = track.firstElementChild;
  const halfWidth = half ? half.getBoundingClientRect().width : 0;
  if (!(halfWidth > 0)) {
    track.style.removeProperty("animation");
    return;
  }

  // Sabit hız: yarım şerit genişliği / istenen hız = tur süresi.
  const duration = Math.max(6, halfWidth / announcementSpeed());
  void track.offsetWidth;
  track.style.setProperty("--announcement-duration", `${duration.toFixed(2)}s`);
  track.style.removeProperty("animation");
}

function renderAnnouncement() {
  if (!els.announcement || !els.announcementTrack) return;

  const text = String(snapshot.announcement || "")
    .replace(/\s+/g, " ")
    .trim();
  if (text === currentAnnouncement) return;

  currentAnnouncement = text;
  clearTimeout(announcementResizeTimer);

  if (!text) {
    els.announcement.hidden = true;
    els.announcementTrack.innerHTML = "";
    els.announcementTrack.style.removeProperty("--announcement-duration");
    els.announcementTrack.style.removeProperty("animation");
    return;
  }

  els.announcement.hidden = false;
  layoutAnnouncement();
}

window.addEventListener("resize", () => {
  fitMobileScreen();
  if (!currentAnnouncement) return;
  clearTimeout(announcementResizeTimer);
  announcementResizeTimer = setTimeout(layoutAnnouncement, 120);
});

window.visualViewport?.addEventListener("resize", fitMobileScreen);

if (document.fonts) {
  document.fonts.ready.then(() => {
    if (currentAnnouncement) layoutAnnouncement();
    fitMobileScreen();
  });
  document.fonts.addEventListener?.("loadingdone", () => {
    fitMobileScreen();
    if (!currentAnnouncement) return;
    clearTimeout(announcementResizeTimer);
    announcementResizeTimer = setTimeout(layoutAnnouncement, 80);
  });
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
  renderAnnouncement();
  renderStatus();
  renderContactActions();
  renderPanels();
  fitMobileScreen();
}

// ---------------------------------------------------------------------------
// Canlı fiyat akışı
// ---------------------------------------------------------------------------

function connectStream() {
  SeyhmusFeed.subscribe((next) => {
    snapshot = next;
    render();
  });
}

// ---------------------------------------------------------------------------
// Kopyalama ve seçimi engelle (yalnızca fiyat ekranı)
// ---------------------------------------------------------------------------

function blockScreenCopy(event) {
  event.preventDefault();
}

for (const type of ["copy", "cut", "selectstart", "dragstart", "contextmenu"]) {
  document.addEventListener(type, blockScreenCopy);
}

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;

  const key = event.key.toLowerCase();
  if (key === "c" || key === "x" || key === "a") {
    event.preventDefault();
  }
});

// Geliştirici araçları ve kaynak görüntüleme kısayollarını caydırıcı olarak
// engelle. Bu yalnızca meraklı kullanıcıları yavaşlatır; tarayıcı menüsü,
// önceden açılmış DevTools veya harici araçlarla aşılabilir.
document.addEventListener("keydown", (event) => {
  const key = (event.key || "").toLowerCase();
  const code = event.code || "";
  const modifier = event.ctrlKey || event.metaKey;

  const blocked =
    key === "f12" ||
    code === "F12" ||
    key === "contextmenu" ||
    code === "ContextMenu" ||
    (modifier &&
      event.shiftKey &&
      ["KeyI", "KeyJ", "KeyC", "KeyK"].includes(code)) ||
    (event.metaKey &&
      event.altKey &&
      ["KeyI", "KeyJ", "KeyC", "KeyU"].includes(code)) ||
    (modifier &&
      !event.altKey &&
      !event.shiftKey &&
      ["KeyU", "KeyS"].includes(code));

  if (!blocked) return;

  event.preventDefault();
  event.stopPropagation();
});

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
