// Otomatik üretildi: scripts/build-vercel.mjs
// Bu dosyayı elle düzenlemeyin.

export const adminHtml = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#070708" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Yönetim | Fiyat Ekranı</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Roboto+Slab:wght@500;600;700&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="/style.css" />
    <link rel="stylesheet" href="/admin.css" />
  </head>
  <body class="admin">
    <header class="topbar wrap">
      <div class="brand">
        <div class="brand-text">
          <h1>YÖNETİM PANELİ</h1>
          <p class="sub">
            <span class="status-chip">
              <span class="dot" id="statusDot"></span>
              <span id="statusText">Bağlanıyor…</span>
            </span>
            <span class="sub-sep" aria-hidden="true">◆</span>
            <span>Başlık, ürün adları, has alış/satış ve TL bazlı kâr ayarları</span>
          </p>
        </div>
      </div>

      <div class="top-right">
        <div class="clock" id="clock">--:--:--</div>
        <div class="admin-links">
          <a class="back-link" href="/">← Fiyat Ekranı</a>
          <span class="link-sep" aria-hidden="true">◆</span>
          <button id="logout" class="logout-btn" type="button">Çıkış</button>
        </div>
      </div>
    </header>

    <main class="wrap admin-main">
      <section class="bulk-card">
        <div class="bulk-head">
          <h2>EKRAN AYARLARI</h2>
          <p>
            Fiyat ekranı başlığını ve ürün adlarını değiştir; has altının alış ve
            satış fiyatını birbirinden bağımsız olarak yukarı veya aşağı ayarla.
          </p>
        </div>

        <div class="settings-fields">
          <label class="field title-field">
            <span>Fiyat ekranı başlığı</span>
            <span class="text-input">
              <input
                id="screenTitle"
                type="text"
                maxlength="40"
                placeholder="FİYAT EKRANI"
                autocomplete="off"
                spellcheck="false"
              />
            </span>
          </label>

          <div class="has-block">
            <span class="field-label">Has altın (GAU/TRY) fiyat ayarı</span>

            <div class="has-grid">
              <div class="has-side">
                <span class="has-side-title">Alış fiyatı</span>
                <div class="has-controls">
                  <button
                    class="step"
                    type="button"
                    data-has-side="bid"
                    data-step="-10"
                    aria-label="Has alış fiyatını 10 TL düşür"
                  >
                    −10
                  </button>
                  <button
                    class="step"
                    type="button"
                    data-has-side="bid"
                    data-step="-1"
                    aria-label="Has alış fiyatını 1 TL düşür"
                  >
                    −1
                  </button>
                  <span class="pct has-input">
                    <input
                      id="hasBidOffset"
                      type="number"
                      step="1"
                      inputmode="decimal"
                      placeholder="0"
                      aria-label="Has alış fiyatı ayarı (TL)"
                    />
                    <i>₺</i>
                  </span>
                  <button
                    class="step"
                    type="button"
                    data-has-side="bid"
                    data-step="1"
                    aria-label="Has alış fiyatını 1 TL artır"
                  >
                    +1
                  </button>
                  <button
                    class="step"
                    type="button"
                    data-has-side="bid"
                    data-step="10"
                    aria-label="Has alış fiyatını 10 TL artır"
                  >
                    +10
                  </button>
                </div>
              </div>

              <div class="has-side">
                <span class="has-side-title">Satış fiyatı</span>
                <div class="has-controls">
                  <button
                    class="step"
                    type="button"
                    data-has-side="ask"
                    data-step="-10"
                    aria-label="Has satış fiyatını 10 TL düşür"
                  >
                    −10
                  </button>
                  <button
                    class="step"
                    type="button"
                    data-has-side="ask"
                    data-step="-1"
                    aria-label="Has satış fiyatını 1 TL düşür"
                  >
                    −1
                  </button>
                  <span class="pct has-input">
                    <input
                      id="hasAskOffset"
                      type="number"
                      step="1"
                      inputmode="decimal"
                      placeholder="0"
                      aria-label="Has satış fiyatı ayarı (TL)"
                    />
                    <i>₺</i>
                  </span>
                  <button
                    class="step"
                    type="button"
                    data-has-side="ask"
                    data-step="1"
                    aria-label="Has satış fiyatını 1 TL artır"
                  >
                    +1
                  </button>
                  <button
                    class="step"
                    type="button"
                    data-has-side="ask"
                    data-step="10"
                    aria-label="Has satış fiyatını 10 TL artır"
                  >
                    +10
                  </button>
                </div>
              </div>
            </div>

            <div class="has-preview-row">
              <p class="has-preview">
                Alış:
                <span id="hasCurrentBid">—</span>
                <span class="arrow">→</span>
                <b id="hasNewBid">—</b>
              </p>
              <p class="has-preview">
                Satış:
                <span id="hasCurrentAsk">—</span>
                <span class="arrow">→</span>
                <b id="hasNewAsk">—</b>
              </p>
            </div>

            <button id="hasReset" class="btn ghost small has-reset" type="button">
              Has ayarını sıfırla
            </button>
          </div>
        </div>

      </section>

      <section class="bulk-card">
        <div class="bulk-head">
          <h2>TOPLU KÂR (TL)</h2>
          <p>
            Tüm ürünlerde alış fiyatından girilen tutarı düş, satış fiyatına girilen tutarı ekle.
          </p>
        </div>

        <div class="bulk-fields">
          <label class="field">
            <span>Alış düşür (TL)</span>
            <span class="pct">
              <input id="bulkBid" type="number" min="0" step="1" inputmode="decimal" placeholder="0" />
              <i>₺</i>
            </span>
          </label>

          <label class="field">
            <span>Satış yükselt (TL)</span>
            <span class="pct">
              <input id="bulkAsk" type="number" min="0" step="1" inputmode="decimal" placeholder="0" />
              <i>₺</i>
            </span>
          </label>

          <button id="applyAll" class="btn primary" type="button">Tümüne Uygula</button>
          <button id="resetAll" class="btn ghost" type="button">Sıfırla</button>
        </div>
      </section>

      <div id="adminPanels" class="admin-panels">
        <div class="empty">Fiyatlar yükleniyor…</div>
      </div>
    </main>

    <div class="save-bar">
      <div class="wrap save-bar-inner">
        <div class="save-meta">
          <span class="save-badge" id="saveBadge" role="status" aria-live="polite">Hazır</span>
          <span class="updated">Son fiyat: <span id="lastUpdate">—</span></span>
        </div>
        <button id="saveSettings" class="btn primary save-btn" type="button" disabled>
          Kaydet
        </button>
      </div>
    </div>

    <script src="/feed.js"></script>
    <script src="/admin.js"></script>
  </body>
</html>
`;

export const loginHtml = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <meta name="theme-color" content="#070708" />
    <meta name="robots" content="noindex, nofollow" />
    <title>Yönetim Girişi | Fiyat Ekranı</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Roboto+Slab:wght@500;600;700&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="/style.css" />
    <link rel="stylesheet" href="/login.css" />
  </head>
  <body class="login-body">
    <main class="login-shell">
      <div class="login-brand">
        <span class="login-kicker">ALTIN FİYATLARI</span>
        <h1>FİYAT EKRANI</h1>
      </div>

      <section class="login-card" aria-labelledby="loginTitle">
        <p class="login-eyebrow">YÖNETİM PANELİ</p>
        <h2 id="loginTitle">Giriş Yap</h2>
        <p class="login-sub">Devam etmek için kullanıcı adı ve şifrenizi girin.</p>

        <form id="loginForm" class="login-form" autocomplete="on">
          <label class="login-field">
            <span>Kullanıcı adı</span>
            <span class="login-input">
              <input
                id="username"
                name="username"
                type="text"
                autocomplete="username"
                autocapitalize="none"
                spellcheck="false"
                required
              />
            </span>
          </label>

          <label class="login-field">
            <span>Şifre</span>
            <span class="login-input">
              <input
                id="password"
                name="password"
                type="password"
                autocomplete="current-password"
                required
              />
              <button
                id="togglePassword"
                class="toggle-password"
                type="button"
                aria-label="Şifreyi göster"
              >
                Göster
              </button>
            </span>
          </label>

          <p id="loginError" class="login-error" role="alert" aria-live="assertive" hidden></p>

          <button id="loginSubmit" class="login-submit" type="submit">Giriş Yap</button>
        </form>

        <p class="login-note">Bu alan yalnızca yetkili kullanıcılar içindir.</p>
      </section>

      <a class="login-back" href="/">← Fiyat Ekranına dön</a>
    </main>

    <script src="/login.js"></script>
  </body>
</html>
`;
