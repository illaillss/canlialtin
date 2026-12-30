/* Ortak canlı fiyat istemcisi.
 * Tarayıcı kendi Worker'ındaki /ws WebSocket aktarımına bağlanır; Worker
 * upstream akışına kendi adına bağlanır. Ekran ve yönetim paneli aynı anlık
 * görüntüyü kullanır. Fiyat ve ayar mesajları aynı /ws kanalından gelir;
 * /api/settings yalnızca ilk açılışta ve bağlantı koptuğunda seyrek yedek
 * olarak okunur.
 */

(function () {
  "use strict";

  // Tarayıcı doğrudan upstream sunucuya değil, kendi Worker'ımızdaki /ws
  // aktarımına bağlanır; upstream sunucu ziyaretçinin IP'sini ve Origin'ini
  // görmez.
  const UPSTREAM =
    window.SEYHMUS_UPSTREAM_URL ||
    `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws`;

  const HAS_CODE = "GAUTRY";
  const BILEZIK_CODE = "BILEZIK22";
  const DEFAULT_BILEZIK_BID_MULTIPLIER = 0.908;
  const DEFAULT_BILEZIK_ASK_MULTIPLIER = 0.93;
  const FOOTNOTE_MAX_LENGTH = 120;
  const MULTIPLIER_MAX = 1000;
  const SETTINGS_CHANNEL = "seyhmus-settings-v1";
  const SETTINGS_FALLBACK_MS = 30000;

  const fallbackSettings = {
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

  let settings = { ...fallbackSettings };
  let rawPrices = [];
  let lastUpdate = null;
  let status = "connecting";

  let socket = null;
  let retryMs = 1000;
  let reconnectTimer = null;
  let socketOpenedBefore = false;
  let settingsFallbackTimer = null;
  let settingsChannel = null;
  let settingsPushVersion = 0;

  const listeners = new Set();
  const previousAsk = new Map();

  function normalizeSocialUrl(input, hosts, origin) {
    if (typeof input !== "string") return "";

    const raw = input
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 200);
    if (!raw) return "";

    if (/^@?[A-Za-z0-9._]{1,30}$/.test(raw)) {
      const handle = raw.replace(/^@/, "");
      if (!handle || handle === "." || handle === "..") return "";
      return `${origin}/${handle}`;
    }

    let url;
    try {
      const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw)
        ? raw
        : `https://${raw.replace(/^\/+/, "")}`;
      url = new URL(candidate);
    } catch {
      return "";
    }

    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password) return "";

    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (!hosts.includes(host)) return "";

    const path = url.pathname.replace(/\/{2,}/g, "/");
    const result = `${origin}${path === "/" ? "" : path}${url.search}`;
    return result.length <= 250 ? result : "";
  }

  function normalizeInstagram(input) {
    return normalizeSocialUrl(
      input,
      ["instagram.com", "instagr.am"],
      "https://www.instagram.com"
    );
  }

  function normalizeX(input) {
    return normalizeSocialUrl(
      input,
      ["x.com", "twitter.com"],
      "https://x.com"
    );
  }

  const MAPS_SEARCH_BASE = "https://www.google.com/maps/search/?api=1&query=";
  const MAPS_GOOGLE_HOSTS = [
    "google.com",
    "www.google.com",
    "maps.google.com",
    "google.com.tr",
    "www.google.com.tr",
    "maps.google.com.tr",
  ];

  function normalizeMaps(input) {
    if (typeof input !== "string") return "";

    const raw = input
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 1000);
    if (!raw) return "";

    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
    const looksLikeUrl =
      hasScheme ||
      raw.startsWith("//") ||
      (!/\s/.test(raw) &&
        /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i.test(raw));

    if (!looksLikeUrl) {
      const query = raw.slice(0, 300).replace(/\s+/g, " ").trim();
      if (!query) return "";

      const search = `${MAPS_SEARCH_BASE}${encodeURIComponent(query)}`;
      return search.length <= 1000 ? search : "";
    }

    let url;
    try {
      const candidate = hasScheme ? raw : `https://${raw.replace(/^\/+/, "")}`;
      url = new URL(candidate);
    } catch {
      return "";
    }

    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password || url.port) return "";

    const host = url.hostname.toLowerCase();
    const path = url.pathname.replace(/\/{2,}/g, "/");
    const isMapsPath = path === "/maps" || path.startsWith("/maps/");

    let allowed = false;
    if (MAPS_GOOGLE_HOSTS.includes(host)) {
      allowed = host.startsWith("maps.") || isMapsPath;
    } else if (host === "maps.app.goo.gl") {
      allowed = path !== "/";
    } else if (host === "goo.gl" || host === "www.goo.gl") {
      allowed = isMapsPath;
    }

    if (!allowed) return "";

    const result = `https://${host}${path}${url.search}${url.hash}`;
    return result.length <= 1000 ? result : "";
  }

  function normalizeMultiplier(value, fallback) {
    if (value === null || value === undefined) return fallback;
    const text = String(value).trim().replace(",", ".");
    if (!text) return fallback;

    const n = Number(text);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(MULTIPLIER_MAX, Math.max(0, n));
  }

  function normalizeFootnotes(input) {
    const footnotes = {};

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return footnotes;
    }

    for (const [code, value] of Object.entries(input)) {
      if (typeof value !== "string") continue;

      const key = String(code).slice(0, 40);
      if (!key) continue;

      const footnote = value
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, FOOTNOTE_MAX_LENGTH)
        .trim();

      if (footnote) footnotes[key] = footnote;
    }

    return footnotes;
  }

  function normalizeSettings(input) {
    const source = input && typeof input === "object" ? input : {};

    const titleRaw = typeof source.title === "string" ? source.title : "";
    const title =
      titleRaw.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40) ||
      "FİYAT EKRANI";

    const announcement =
      typeof source.announcement === "string"
        ? source.announcement
            .replace(/[\u0000-\u001f\u007f]+/g, " ")
            .replace(/\s+/g, " ")
            .trim()
        : "";

    let phoneDigits =
      typeof source.phone === "string" ? source.phone.replace(/\D/g, "") : "";
    if (phoneDigits.length === 11 && phoneDigits.startsWith("0")) {
      phoneDigits = "90" + phoneDigits.slice(1);
    }
    const phone = phoneDigits.slice(0, 15);

    const legacy = Number(source.hasOffset) || 0;
    const hasBidOffset =
      source.hasBidOffset === undefined
        ? legacy
        : Number(source.hasBidOffset) || 0;
    const hasAskOffset =
      source.hasAskOffset === undefined
        ? legacy
        : Number(source.hasAskOffset) || 0;

    const margins = {};
    if (source.margins && typeof source.margins === "object") {
      for (const [code, value] of Object.entries(source.margins)) {
        if (!value || typeof value !== "object") continue;
        const bidTL = Math.max(0, Number(value.bidTL) || 0);
        const askTL = Math.max(0, Number(value.askTL) || 0);
        if (bidTL > 0 || askTL > 0) margins[code] = { bidTL, askTL };
      }
    }

    const names = {};
    if (source.names && typeof source.names === "object") {
      for (const [code, value] of Object.entries(source.names)) {
        if (typeof value !== "string") continue;
        const name = value
          .replace(/[\u0000-\u001f]/g, "")
          .trim()
          .slice(0, 40);
        if (name) names[String(code)] = name;
      }
    }

    const instagram = normalizeInstagram(source.instagram);
    const x = normalizeX(source.x);
    const maps = normalizeMaps(source.maps);

    const bilezikSource =
      source.bilezik &&
      typeof source.bilezik === "object" &&
      !Array.isArray(source.bilezik)
        ? source.bilezik
        : {};
    const bilezik = {
      bidMultiplier: normalizeMultiplier(
        bilezikSource.bidMultiplier,
        DEFAULT_BILEZIK_BID_MULTIPLIER
      ),
      askMultiplier: normalizeMultiplier(
        bilezikSource.askMultiplier,
        DEFAULT_BILEZIK_ASK_MULTIPLIER
      ),
    };

    const footnotes = normalizeFootnotes(source.footnotes);

    return {
      title,
      announcement,
      phone,
      instagram,
      x,
      maps,
      hasBidOffset,
      hasAskOffset,
      margins,
      names,
      bilezik,
      footnotes,
    };
  }

  function applySettings(list) {
    const adjusted = list.map((price) => {
      const hasBidAdjustment =
        price.code === HAS_CODE ? settings.hasBidOffset : 0;
      const hasAskAdjustment =
        price.code === HAS_CODE ? settings.hasAskOffset : 0;

      const margin = settings.margins[price.code] || {
        bidTL: 0,
        askTL: 0,
      };

      const bid = Math.max(
        0,
        price.bid + hasBidAdjustment - margin.bidTL
      );
      const ask = Math.max(
        0,
        price.ask + hasAskAdjustment + margin.askTL
      );

      return {
        ...price,
        bid: Number(bid.toFixed(4)),
        ask: Number(ask.toFixed(4)),
        rawBid: price.bid,
        rawAsk: price.ask,
        hasBidOffset: hasBidAdjustment,
        hasAskOffset: hasAskAdjustment,
        bidTL: margin.bidTL,
        askTL: margin.askTL,
      };
    });

    const hasIndex = adjusted.findIndex((price) => price.code === HAS_CODE);
    if (
      hasIndex === -1 ||
      adjusted.some((price) => price.code === BILEZIK_CODE)
    ) {
      return adjusted;
    }

    const hasPrice = adjusted[hasIndex];
    const bidMultiplier = normalizeMultiplier(
      settings.bilezik?.bidMultiplier,
      DEFAULT_BILEZIK_BID_MULTIPLIER
    );
    const askMultiplier = normalizeMultiplier(
      settings.bilezik?.askMultiplier,
      DEFAULT_BILEZIK_ASK_MULTIPLIER
    );
    const bid = Math.max(0, hasPrice.bid * bidMultiplier);
    const ask = Math.max(0, hasPrice.ask * askMultiplier);

    adjusted.splice(hasIndex + 1, 0, {
      code: BILEZIK_CODE,
      category: hasPrice.category || "KUYUMCU",
      description: "22 Ayar Bilezik",
      bid: Number(bid.toFixed(4)),
      ask: Number(ask.toFixed(4)),
      rawBid: hasPrice.bid,
      rawAsk: hasPrice.ask,
      hasBidOffset: 0,
      hasAskOffset: 0,
      bidTL: 0,
      askTL: 0,
      time: hasPrice.time ?? null,
      change: Number(hasPrice.change) || 0,
      synthetic: true,
      baseBid: hasPrice.bid,
      baseAsk: hasPrice.ask,
      bidMultiplier,
      askMultiplier,
    });

    return adjusted;
  }

  function snapshot() {
    return {
      status,
      title: settings.title,
      announcement: settings.announcement,
      phone: settings.phone,
      instagram: settings.instagram,
      x: settings.x,
      maps: settings.maps,
      names: settings.names,
      footnotes: settings.footnotes,
      lastUpdate,
      prices: applySettings(rawPrices),
    };
  }

  function emit() {
    const value = snapshot();
    for (const listener of listeners) {
      try {
        listener(value);
      } catch (error) {
        console.error("[feed] Dinleyici hatası:", error);
      }
    }
  }

  function subscribe(listener) {
    listeners.add(listener);
    try {
      listener(snapshot());
    } catch (error) {
      console.error("[feed] Dinleyici hatası:", error);
    }
    return () => listeners.delete(listener);
  }

  function settingsEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function setupSettingsChannel() {
    if (typeof BroadcastChannel !== "function") return;

    try {
      settingsChannel = new BroadcastChannel(SETTINGS_CHANNEL);
      settingsChannel.onmessage = (event) => {
        const message = event.data;
        if (!message || message.type !== "settings" || !message.settings) return;

        applyRemoteSettings(message.settings, { push: true });
      };
    } catch {
      settingsChannel = null;
    }
  }

  function applyRemoteSettings(input, { push = false } = {}) {
    if (push) settingsPushVersion += 1;

    const next = normalizeSettings(input);
    if (settingsEqual(next, settings)) return false;

    settings = next;
    emit();
    return true;
  }

  async function refreshSettings() {
    const versionAtStart = settingsPushVersion;

    try {
      const response = await fetch("/api/settings", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();

      // İstek sürerken /ws veya BroadcastChannel'dan daha yeni ayar geldiyse
      // eski HTTP cevabıyla üzerine yazma.
      if (settingsPushVersion !== versionAtStart) return;

      applyRemoteSettings(data);
    } catch {
      // Ayarlar alınamazsa mevcut değerlerle devam et.
    }
  }

  function stopSettingsFallback() {
    if (settingsFallbackTimer === null) return;

    clearTimeout(settingsFallbackTimer);
    settingsFallbackTimer = null;
  }

  // Yalnızca /ws bağlantısı kopukken devreye giren seyrek yedek kontrol.
  // Bağlantı açıkken ayarlar /ws üzerinden anlık gelir; polling yapılmaz.
  function scheduleSettingsFallback() {
    if (settingsFallbackTimer !== null) return;

    settingsFallbackTimer = setTimeout(async () => {
      settingsFallbackTimer = null;

      if (socket && socket.readyState === WebSocket.OPEN) return;

      if (document.visibilityState === "visible") {
        await refreshSettings();
      }

      if (!socket || socket.readyState !== WebSocket.OPEN) {
        scheduleSettingsFallback();
      }
    }, SETTINGS_FALLBACK_MS);
  }

  function updateSettings(input, options = {}) {
    settingsPushVersion += 1;
    settings = normalizeSettings(input);
    emit();

    if (options.broadcast && settingsChannel) {
      try {
        settingsChannel.postMessage({ type: "settings", settings });
      } catch {
        // Kanal kapanmışsa yoksay.
      }
    }
  }

  function parsePriceList(data) {
    if (!Array.isArray(data)) return null;

    const next = [];

    for (const item of data) {
      if (!item || typeof item.Code !== "string") continue;

      const ask = Number(item.Ask);
      const bid = Number(item.Bid);
      if (!Number.isFinite(ask) || !Number.isFinite(bid)) continue;

      const previous = previousAsk.get(item.Code);
      let change = 0;

      if (previous !== undefined && previous !== 0 && ask !== previous) {
        change = Number(((1 - previous / ask) * 100).toFixed(2));
      }

      previousAsk.set(item.Code, ask);

      next.push({
        code: item.Code,
        category: item.Category || "DİĞER",
        description: item.Description || "",
        bid,
        ask,
        time: item.Time || null,
        change,
      });
    }

    return next.length ? next : null;
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    const delay = retryMs;
    retryMs = Math.min(retryMs * 2, 30000);
    reconnectTimer = setTimeout(connect, delay);
  }

  function connect() {
    clearTimeout(reconnectTimer);

    if (
      socket &&
      (socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (rawPrices.length) {
      status = "reconnecting";
      emit();
    } else {
      status = "connecting";
      emit();
    }

    let ws;
    try {
      ws = new WebSocket(UPSTREAM);
    } catch {
      status = "reconnecting";
      emit();
      scheduleSettingsFallback();
      scheduleReconnect();
      return;
    }
    socket = ws;

    ws.onopen = () => {
      if (socket !== ws) return;

      retryMs = 1000;
      status = "connected";
      stopSettingsFallback();

      // Yeniden bağlanışta kaçırılmış ayar olabilir; tek seferlik yedek tazeleme.
      if (socketOpenedBefore) {
        refreshSettings();
      }
      socketOpenedBefore = true;

      emit();
    };

    ws.onmessage = (event) => {
      if (socket !== ws) return;

      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      // PriceHub ayar mesajı: { type: "settings", data: settings }
      if (
        data &&
        typeof data === "object" &&
        !Array.isArray(data) &&
        data.type === "settings"
      ) {
        const nextSettings =
          data.data && typeof data.data === "object"
            ? data.data
            : data.settings && typeof data.settings === "object"
              ? data.settings
              : null;
        if (nextSettings) applyRemoteSettings(nextSettings, { push: true });
        return;
      }

      const next = parsePriceList(data);
      if (!next) return;

      rawPrices = next;
      lastUpdate = new Date().toISOString();
      status = "connected";
      emit();
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // Bağlantı zaten kapanmış olabilir.
      }
    };

    ws.onclose = () => {
      if (socket !== ws) return;

      socket = null;
      status = "reconnecting";
      emit();
      scheduleSettingsFallback();
      scheduleReconnect();
    };
  }

  function reconnectNow() {
    retryMs = 1000;
    clearTimeout(reconnectTimer);
    connect();
  }

  window.addEventListener("online", reconnectNow);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (socket && socket.readyState === WebSocket.OPEN) return;

    refreshSettings();

    if (!socket || socket.readyState === WebSocket.CLOSED) {
      reconnectNow();
    }
  });

  window.SeyhmusFeed = {
    subscribe,
    updateSettings,
    refreshSettings,
    getSnapshot: snapshot,
    getSettings: () => settings,
    reconnect: reconnectNow,
    upstream: UPSTREAM,
  };

  setupSettingsChannel();
  refreshSettings();
  connect();

  window.addEventListener(
    "pagehide",
    () => {
      stopSettingsFallback();
      try {
        settingsChannel?.close();
      } catch {
        // Kanal zaten kapanmış olabilir.
      }
    },
    { once: true }
  );
})();
