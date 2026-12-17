# Canlı Altın Fiyat Ekranı – Cloudflare Workers + KV

`https://www.sahapkuyumcu.com/Fiyat-Ekrani` sayfasındaki altın fiyatlarını
canlı olarak gösteren, yönetim paneli üzerinden başlık, ürün adı, has altın
ofseti ve TL kâr oranı ayarlanabilen web uygulaması.

Site Angular ile geliştirilmiş bir uygulamadır; fiyatlar sayfanın HTML'inde
veya bir REST API'de **bulunmaz**. Veri, sitenin bağlandığı aynı WebSocket
akışından anlık olarak push edilir:

```
wss://sslsocket.aifanet.com/5.250.255.173/14002
```

Uygulama tamamen **Cloudflare Workers** üzerinde çalışır:

- Statik dosyalar (`public/`) Cloudflare Workers Static Assets ile sunulur.
- `/api/...` rotaları ve giriş korumalı `/admin` sayfası Worker tarafından
  karşılanır.
- Ekran ayarları ve kâr oranları **Workers KV** (`env.AYARLAR_KV`) üzerinde
  saklanır.
- Tarayıcı, Worker üzerindeki `/ws` WebSocket aktarımına bağlanır. Worker
  upstream bağlantısını kendi adına açarak ziyaretçilerin IP'sini, Origin'ini
  ve çerezlerini upstream sunucuya göstermez.

## Özellikler

- Canlı altın fiyatları; değişen satırlar yeşil/kırmızı vurgulanır.
- Koyu (siyaha yakın) tema, altın rengi vurgular ve mobil uyumlu düzen.
- Üst çubukta ekran başlığı solda, saat sağda; küçük yuvarlak iletişim
  ikonları (arama, WhatsApp, Instagram, X, Haritalar) başlık ile saat
  arasında tek sıra halinde yatay olarak durur. Hiç buton yoksa üst çubuk
  sade kalır.
- Yönetim panelinden ekran başlığı, telefon/WhatsApp numarası, Instagram, X
  ve harita adresleri ile ürün adları düzenlenebilir.
- Telefon numarası kaydedildiğinde ana ekranda yalnızca ikonlardan oluşan
  arama ve WhatsApp butonları görünür; numara boşsa bu iki buton gizlenir.
- Instagram / X adresi kaydedildiğinde ana ekranda gerçek SVG ikonlu
  Instagram ve X butonları görünür; hangisi boşsa yalnızca o buton
  gizlenir.
- Haritalar alanına işletme adresi veya Google Maps bağlantısı
  kaydedildiğinde konum ikonlu Haritalar butonu görünür. Düz adres Google
  Haritalar aramasına dönüştürülür. Hiçbir iletişim alanı dolu değilse buton
  grubu tamamen kaybolur.
- Üst çubuk, paneller ve satır aralıkları kompakt tutulur; mobilde ve
  masaüstünde sayfa gereksiz aşağı sarkmaz.
- Has altın için alış/satış ofseti; ürün bazında alıştan düşülecek ve satışa
  eklenecek TL kâr oranları.
- **Kaydet** butonuyla anında güncelleme: aynı tarayıcıdaki sekmeler
  `BroadcastChannel`, diğer cihazlar en geç 1 saniye içinde güncellenir.
- `/api/prices` JSON ve `/api/prices.csv` Excel uyumlu CSV çıktısı.
- Masaüstünde (1200 px ve üzeri) ekran ve panel %150 ölçekle gösterilir.
- Fiyat ekranında ticker, `%` / `DEĞİŞİM` sütunu ve “Son güncelleme” yazısı
  gösterilmez.
- Fiyat akışı `/ws` aktarımı üzerinden gizli bağlantıyla alınır: upstream
  sunucu yalnızca Cloudflare Worker bağlantısını görür, ziyaretçinin
  kimliğini ve site adresini görmez.

## Gereksinimler

- Node.js 22 veya üzeri (test: Node 24)
- Cloudflare hesabı (yayına almak için)
- Wrangler (proje bağımlılığı olarak kurulur)

## Yerel geliştirme

```bash
npm install
```

Yerel yönetim girişi için `.dev.vars.example` dosyasını `.dev.vars` olarak
kopyalayın ve değerleri doldurun:

```bash
copy .dev.vars.example .dev.vars
```

`.dev.vars` içeriği:

```
ADMIN_USER=kullanici-adi
ADMIN_PASSWORD=guclu-bir-sifre
SESSION_SECRET=rastgele-uzun-bir-anahtar
```

`.dev.vars` git'e eklenmez. `SESSION_SECRET` tanımlı değilse oturum imzası
için `ADMIN_PASSWORD` kullanılır; ikisi de yoksa yönetim girişi kapalı kalır.

Worker'ı başlatın:

```bash
npm run dev
# veya
npm start
```

Tarayıcıda açın: **http://localhost:8787**

Windows'ta `baslat.cmd` dosyasına çift tıklayarak da başlatabilirsiniz;
bağımlılıklar kurulur, Worker açılır ve tarayıcı otomatik olarak açılır.

Yerel KV verisi `.wrangler/state` altında tutulur ve Worker yeniden
başlatıldığında korunur. Sıfırdan başlamak için `.wrangler` klasörünü
silebilirsiniz.

## Cloudflare'e dağıtım

Proje Cloudflare Workers üzerinde yayındadır:

- **https://canlialtin.org**
- **https://www.canlialtin.org**

`wrangler.jsonc` içinde Worker adı, gerçek `AYARLAR_KV` namespace kimliği ve
özel alan adları tanımlıdır. `workers_dev` ve önizleme URL'leri kapalıdır;
site yalnızca özel alan adlarından sunulur.

### Güncelleme

Kod değişikliğinden sonra:

```bash
npm run deploy
```

Wrangler, Worker'ı ve `public/` altındaki statik dosyaları yayınlar.

### Yeni bir Cloudflare hesabına taşıma

1. Cloudflare oturumu açın:

   ```bash
   npx wrangler login
   ```

2. KV namespace oluşturun:

   ```bash
   npx wrangler kv namespace create AYARLAR_KV
   ```

   Çıktıdaki `id` değerini `wrangler.jsonc` içindeki `kv_namespaces`
   bölümüne yazın.

3. Yönetim secret'larını tanımlayın:

   ```bash
   npx wrangler secret put ADMIN_USER
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET
   ```

   Bu değerler `wrangler.jsonc` veya depoya yazılmaz. `SESSION_SECRET` için
   uzun ve rastgele bir değer kullanın.

4. `wrangler.jsonc` içindeki `routes` bölümünde alan adlarını kendi
   zone'unuza göre güncelleyin ve yayına alın:

   ```bash
   npm run deploy
   ```

### Ayarların ilk değerleri

KV boşken:

- Ekran ayarları `ayarlar.json` içeriğinden,
- Kâr oranları `kar-oranlari.json` içeriğinden (boşsa `ayarlar.json`
  içindeki `margins` alanından)

okunur. İlk **Kaydet** işleminden sonra değerler KV'ye yazılır ve
`ayarlar.json` yalnızca yedek/varsayılan olarak kalır.

## Uç noktalar

| Adres | Yöntem | Açıklama |
| --- | --- | --- |
| `/` | GET | Canlı fiyat ekranı |
| `/admin` | GET | Yönetim paneli (giriş korumalı) |
| `/admin/login` | GET | Yönetim giriş sayfası |
| `/api/prices` | GET | Güncel fiyatlar (ayarlar uygulanmış, JSON) |
| `/api/prices.json` | GET | `/api/prices` ile aynı |
| `/api/prices.csv` | GET | Excel uyumlu CSV |
| `/api/settings` | GET | Kayıtlı ekran ayarları |
| `/api/ayarlar` | GET | `/api/settings` ile aynı |
| `/api/ayarlar` | POST | Ayarları kaydet (oturum gerekir) |
| `/api/kar-oranlari` | GET | Kâr oranları |
| `/api/kar-oranlari` | POST | Kâr oranlarını kaydet (oturum gerekir) |
| `/api/admin/login` | POST | Giriş |
| `/api/admin/logout` | POST | Çıkış |
| `/api/admin/session` | GET | Oturum durumu |
| `/api/admin/config` | GET | Ayarları oku (oturum gerekir) |
| `/api/admin/config` | POST | Ayarları kaydet (oturum gerekir) |
| `/ws` | GET | WebSocket aktarımı: tarayıcıyı upstream fiyat akışına Worker üzerinden bağlar |
| `/api/stream` | GET | SSE desteklenmez; canlı akış `/ws` WebSocket aktarımından alınır (501) |

JSON örneği:

```json
{
  "status": "connected",
  "title": "FİYAT EKRANI",
  "phone": "",
  "instagram": "",
  "x": "",
  "maps": "",
  "names": {},
  "lastUpdate": "2026-12-14T18:35:36.000Z",
  "prices": [
    {
      "code": "CEYREK",
      "category": "KUYUMCU",
      "description": "",
      "bid": 9728.0435,
      "ask": 10166.3938,
      "rawBid": 9703.0435,
      "rawAsk": 10116.3938,
      "hasBidOffset": 0,
      "hasAskOffset": 0,
      "bidTL": 25,
      "askTL": 50,
      "time": "2026-12-14T16:35:35.9+03:00",
      "change": 0.12
    }
  ]
}
```

## Yönetim paneli (`/admin`)

Giriş yaptıktan sonra:

- **Fiyat ekranı başlığını** değiştirebilirsiniz. Başlık, **Kaydet**
  butonuna basıldığında ana ekrana ve tarayıcı sekmesine anında yansır.
- **Telefon / WhatsApp numarası** alanına ülke koduyla bir numara girin
  (ör. `905551112233`). Kaydettiğinizde ana ekranda gerçek telefon ve
  WhatsApp ikonlu küçük yuvarlak butonlar (`tel:+...` ve `https://wa.me/...`)
  görünür. Alanı boş bırakırsanız bu iki buton gizlenir. Yerel formattaki
  `05...` numaralar otomatik olarak `90...` şeklinde saklanır.
- **Instagram adresi** ve **X (Twitter) adresi** alanlarına `@kullaniciadi`,
  düz kullanıcı adı veya profil bağlantısı (`https://instagram.com/...`,
  `https://x.com/...`, `https://twitter.com/...`) girebilirsiniz. Adresler
  kanonik biçime (`https://www.instagram.com/...`, `https://x.com/...`)
  dönüştürülerek saklanır. Kaydedildiğinde ana ekranda gerçek SVG ikonlu
  Instagram ve X butonları görünür. Bir alan boşsa yalnızca o buton gizlenir.
  Geçersiz veya farklı siteye ait adresler kaydedilmez.
- **Haritalar adresi** alanına işletme adresini düz metin olarak (ör.
  `Kuruköprü Mahallesi Sefa Özler Caddesi No: 4/A Seyhan / Adana`) veya bir
  Google Maps bağlantısı (`https://www.google.com/maps/...`,
  `https://maps.google.com/...`, `https://maps.app.goo.gl/...`,
  `https://goo.gl/maps/...`, `https://google.com.tr/maps/...`) yapıştırabilirsiniz.
  Düz adres `https://www.google.com/maps/search/?api=1&query=...` aramasına
  dönüştürülür; Google Maps dışındaki adresler reddedilir. Kaydedildiğinde ana
  ekranda konum ikonlu Haritalar butonu görünür; alan boşsa bu buton gizlenir.
- Her ürünün altındaki **Ürün başlığı** alanından o ürün için özel bir ad
  girebilirsiniz. Alanı boş bırakırsanız varsayılan Türkçe ad kullanılır.
- **Has altın (GAU/TRY)** için alış ve satış fiyatı ayarlarını ayrı ayrı
  yapabilirsiniz. `-10 / -1 / +1 / +10` düğmeleriyle veya TL değeri yazarak
  fiyatı artırıp düşürebilirsiniz.
- Ürün bazında **alıştan düşülecek TL** ve **satışa eklenecek TL**
  tutarlarını girebilirsiniz:
  - Alışa `100` yazarsanız ürünün alış fiyatı 100 TL düşer.
  - Satışa `150` yazarsanız ürünün satış fiyatı 150 TL artar.
- Değişiklikler panelin altındaki **Kaydet** butonuyla Workers KV'ye
  yazılır. Aynı tarayıcıdaki açık sekmeler `BroadcastChannel` ile anında,
  diğer cihazlar en geç 1 saniyede güncellenir. KV okumaları `cacheTtl: 30`
  ile yapılır; farklı bölgelerdeki ekranlara yansıma en geç yaklaşık 30
  saniyeyi bulabilir. Yönetim paneli ekranındaki **Kaydet** sonrası aynı
  konumdaki isteklerde değişiklik hemen görülür.
- Masaüstünde (1200 px ve üzeri genişlik) ana ekran ve yönetim paneli %150
  ölçekle gösterilir.

Hesaplama sırası:

1. Has altın için alış/satış ofseti eklenir.
2. Ürünün alış TL kârı düşülür, satış TL kârı eklenir.
3. Negatif fiyat oluşmaması için sonuç en az `0` olarak sınırlandırılır.

Kâr uygulanmış fiyatlar `/api/prices` içinde `bid`/`ask`, ham piyasa
fiyatları `rawBid`/`rawAsk` alanlarında döner.

## Workers KV yapısı

| Anahtar | İçerik |
| --- | --- |
| `ayarlar` | Başlık, `phone`, `instagram`, `x`, `maps`, has ofsetleri, ürün adları ve `margins` |
| `kar-oranlari` | Ürün bazında `bidTL` / `askTL` kâr oranları |
| `login-failures/<sha256>` | Giriş denemesi sayacı (15 dakika TTL) |

Ayarlar kaydedilirken `ayarlar` ve `kar-oranlari` anahtarları birlikte
güncellenir. KV'de kayıt yoksa varsayılanlar proje kökündeki JSON
dosyalarından okunur.

> Workers KV yazımları bölgeler arasında kısa bir gecikmeyle yayılabilir;
> okumalarda `cacheTtl: 30` kullanıldığı için farklı bölgelerdeki ekranlara
> yansıma en geç yaklaşık 30 saniyeyi bulabilir. Her açık ekran saniyede bir
> `/api/settings` okur; yoğun kullanımda KV okuma kotasını izleyin.

## Güvenlik

- Yönetim kullanıcı adı, şifresi ve oturum anahtarı yalnızca ortam
  değişkenlerinden / Worker secret'larından okunur; depoda tutulmaz.
- Oturum çerezi `HttpOnly`, `SameSite=Strict` ve HTTPS'te `Secure` olarak
  gönderilir. Oturumlar 12 saat geçerlidir ve HMAC-SHA256 ile imzalanır.
- 8 hatalı giriş denemesinden sonra ilgili IP 5 dakika kilitlenir. Sayaç
  Workers KV'de tutulur.
- Yönetim API'leri oturum çerezi olmadan 401 döndürür.
- `/admin` ve `/admin/login` sayfaları Worker tarafından korunur;
  `public/admin.html` doğrudan istendiğinde `/admin` adresine yönlendirilir.

## Proje yapısı

```
.
├── public/                 # Statik HTML, CSS, JS
├── src/
│   ├── index.js            # Worker girişi, yönlendirme, API rotaları
│   ├── feed.js             # Upstream WebSocket anlık görüntüsü ve CSV
│   ├── http.js             # JSON/HTML yanıt yardımcıları
│   ├── rate-limit.js       # KV tabanlı giriş denemesi sınırı
│   ├── session.js          # Web Crypto oturum çerezi
│   └── settings.js         # KV ayarları ve varsayılanlar
├── ayarlar.json            # Varsayılan ekran ayarları
├── kar-oranlari.json       # Varsayılan/eski kâr oranları
├── fetch-prices.mjs        # Node CLI: tek seferlik fiyat/CSV aracı
├── wrangler.jsonc          # Worker + Assets + KV yapılandırması
├── .dev.vars.example       # Yerel secret örneği
├── baslat.cmd              # Windows başlatma dosyası
└── package.json
```

## Veriyi tek seferlik çekme

Bu araç Worker'dan bağımsızdır ve Node.js ile çalışır:

```bash
node fetch-prices.mjs
node fetch-prices.mjs --out fiyatlar.json
node fetch-prices.mjs --watch
node fetch-prices.mjs --watch --out benim-fiyatlar.csv
```

`--watch` modunda dosyalar `veri/fiyatlar-YYYY-AA-GG.csv` olarak günlük
oluşturulur. CSV'ler `;` ayraçlı, UTF-8 BOM'ludur ve Türkçe Excel'de
doğrudan açılır. Ondalık ayracı virgüldür.

## Nasıl çalışıyor?

1. Tarayıcıdaki `feed.js`, aynı alan adındaki `/ws` ucuna bağlanır. Worker
   upstream WebSocket akışına kendi adına bağlanır ve gelen mesajları
   tarayıcıya aktarır; istemcinin IP, Origin ve çerez bilgilerini upstream'e
   göndermez, istemciden gelen mesajları da iletmez. `feed.js` gelen fiyat
   listesini normalize eder. Değişim formülü `(1 - eski / yeni) * 100`
   şeklindedir; yüzde değeri arayüzde gösterilmez, yalnızca satır
   vurgusunda kullanılır.
2. `feed.js` her saniye `/api/settings` çağırır; başlık, iletişim/sosyal
   medya/harita adresleri, ürün adları, has ofsetleri ve TL kârları fiyatlara
   ve üst çubuktaki ikon butonlara uygulanır.
3. Worker, `/api/prices` ve CSV isteklerinde upstream WebSocket'e kısa süreli
   bir bağlantı açar; sonuç 2 saniye önbelleklenir.
4. `/admin` ve `/api/admin/config` oturum çereziyle korunur; giriş
   `/api/admin/login` üzerinden yapılır.
5. Ayarlar Workers KV'ye yazılır; KV boşsa `ayarlar.json` ve
   `kar-oranlari.json` varsayılanları kullanılır.
6. Upstream sunucu, Worker'ın kendi adına açtığı bağlantıyı görür; bağlantının
   tamamen görünmez olması teknik olarak mümkün değildir. Gizleme, ziyaretçi
   IP'si / Origin'i / çerezleri ve tarayıcı parmak izi açısından geçerlidir.

## Notlar

- Fiyat akışı herkese açıktır ancak veriler bilgi amaçlıdır; yatırım
  tavsiyesi değildir.
- Bu proje resmî bir uygulama değildir; `sahapkuyumcu.com` ile bağlantılı
  değildir. Veriyi kullanırken sitenin kullanım koşullarına ve mevzuata
  uyunuz.
- Upstream adresi değişirse `wrangler.jsonc` içindeki `UPSTREAM_URL`
  değişkenini veya `fetch-prices.mjs` içindeki `UPSTREAM` sabitini
  güncelleyin.
- Arayüz, sitenin fiyat ekranındaki koyu tema + altın rengi görünümüne
  benzetilmiştir; logo ve marka görselleri kullanılmaz.
