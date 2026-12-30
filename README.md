# Canlı Altın Fiyat Ekranı – Cloudflare Workers + Durable Objects + KV

Canlı altın fiyatlarını bir WebSocket akışından alarak gösteren, yönetim paneli
üzerinden başlık, ürün adı/dipnotu, has altın ofseti, 22 Ayar Bilezik
çarpanları ve TL kâr oranı ayarlanabilen web uygulaması.

Fiyatlar sayfanın HTML'inde veya bir REST API'de **bulunmaz**. Veri, upstream
WebSocket akışından anlık olarak push edilir:

```
wss://sslsocket.aifanet.com/5.250.255.173/14002
```

Uygulama tamamen **Cloudflare Workers** üzerinde çalışır:

- Statik dosyalar (`public/`) Cloudflare Workers Static Assets ile sunulur.
- `/api/...` rotaları ve giriş korumalı `/admin` sayfası Worker tarafından
  karşılanır.
- Ekran ayarları ve kâr oranları güçlü tutarlı **Durable Object**
  (`SettingsStore`, `env.SETTINGS_STORE`) üzerinde saklanır. Workers KV
  (`env.AYARLAR_KV`) yedek/geri dönüş katmanı ve giriş denemesi sayacı için
  kullanılır.
- Tarayıcı, Worker üzerindeki `/ws` WebSocket aktarımına bağlanır; fiyatlar ve
  ayar güncellemeleri aynı kanaldan gelir. `/ws` istekleri tek bir `PriceHub`
  Durable Object örneğine (`env.PRICE_HUB`, `global-price-hub`) yönlendirilir;
  `PriceHub` upstream WebSocket'ine tek bağlantı açar, gelen fiyatları ve ayar
  mesajlarını tüm bağlı ziyaretçilere dağıtır. Ziyaretçilerin IP, Origin ve
  çerezleri upstream sunucuya gösterilmez. `/ws-settings` kanalı eski
  istemcilerle uyumluluk için çalışmaya devam eder.

## Özellikler

- Canlı altın fiyatları; değişen satırlar yeşil/kırmızı vurgulanır.
- Koyu (siyaha yakın) tema, altın rengi vurgular ve mobil uyumlu düzen.
- Üst çubukta ekran başlığı solda, saat sağda; küçük yuvarlak iletişim
  ikonları (arama, WhatsApp, Instagram, X, Haritalar) başlık ile saat
  arasında tek sıra halinde yatay olarak durur. Hiç buton yoksa üst çubuk
  sade kalır.
- Yönetim panelinden ekran başlığı, kayan yazı, telefon/WhatsApp numarası,
  Instagram, X ve harita adresleri ile ürün adları düzenlenebilir.
- **22 AYAR BİLEZİK** hesaplanan bir ürün olarak ekranda gösterilir: satış
  fiyatı has altının son satış fiyatı × satış çarpanı (varsayılan `0.930`),
  alış fiyatı has altının son alış fiyatı × alış çarpanı (varsayılan `0.908`)
  şeklindedir. Masaüstünde **GRAM ALTIN** bölümünün en üstünde, mobilde
  **HAS ALTIN** ile **ÇEYREK** arasında görünür. Çarpanlar yönetim panelinden
  değiştirilebilir.
- Her ürün için isteğe bağlı bir **dipnot** girilebilir (en fazla 120 karakter).
  Girilen dipnot ürünün adının hemen altında küçük yazıyla gösterilir; boş
  bırakılırsa dipnot satırı görünmez.
- Yönetim panelindeki **Kayan yazı (duyuru)** alanına girilen metin, fiyat
  bölümünün üstünde hem mobilde hem masaüstünde sağdan sola, rahat okunacak
  sabit hızda ve kesintisiz olarak akar. Alan boş bırakılırsa şerit tamamen
  gizlenir; ekran normal görünümünde kalır.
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
  masaüstünde sayfa gereksiz aşağı sarkmaz. Mobilde iletişim butonları biraz
  daha büyüktür ve tek sırada kalır.
- Saat rakamları sabit genişlikli hücrelerde gösterilir; saniye değişince
  saatin genişliği ve yanındaki iletişim butonları yerinden oynamaz.
- Fiyat ekranında fareyle metin seçme, kopyalama, sürükleme ve sağ tık menüsü
  kapalıdır. F12, Ctrl+Shift+I/J/C/K, Ctrl+U ve Ctrl+S gibi geliştirici
  araçları/kaynak görüntüleme kısayolları da caydırıcı olarak engellenir;
  bunlar gerçek bir güvenlik önlemi değildir ve tarayıcı menüsü, önceden
  açılmış DevTools veya harici araçlarla aşılabilir. Yönetim paneli ve giriş
  formu etkilenmez.
- Fareyle üzerine gelindiğinde renk, kenarlık veya gölge değişimi olmaz;
  klavye erişilebilirliği için odak (`:focus-visible` / `:focus-within`)
  stilleri korunur.
- Has altın için alış/satış ofseti; ürün bazında alıştan düşülecek ve satışa
  eklenecek TL kâr oranları.
- **Kaydet** butonuyla anında güncelleme: değişiklikler güçlü tutarlı Durable
  Object'e yazılır, `/ws` kanalına `{ "type": "settings", "data": ... }`
  biçiminde hemen iletilir ve bağlı tüm açık ekranlara anında yayınlanır. Aynı
  tarayıcıdaki sekmeler ayrıca `BroadcastChannel` ile senkron kalır;
  `/api/settings` yalnızca ilk açılışta ve `/ws` bağlantısı kopukken seyrek
  (30 saniyelik) yedek olarak okunur.
- `/api/prices` JSON ve `/api/prices.csv` Excel uyumlu CSV çıktısı.
- Masaüstünde (1200 px ve üzeri) ana ekran, pencere boyutuna göre %130–%380
  arasında ölçeklenir; yönetim paneli %130 ölçekle gösterilir. Başlık, iletişim
  butonları, kayan yazı ve fiyat panelleri ekrana tam sığar.
- Fiyat ekranında ticker, `%` / `DEĞİŞİM` sütunu ve “Son güncelleme” yazısı
  gösterilmez.
- Fiyat akışı `/ws` aktarımı üzerinden gizli bağlantıyla alınır: tüm
  ziyaretçiler aynı `PriceHub` Durable Object'i üzerinden upstream'e açılan tek
  bağlantıyı paylaşır; upstream sunucu yalnızca Cloudflare Worker bağlantısını
  görür, ziyaretçinin kimliğini ve site adresini görmez. Yeni bağlanan ekranlara
  son fiyat ve ayar mesajları beklemeden iletilir; upstream koparsa bağlantı
  otomatik yenilenir.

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

Yerel KV ve Durable Object verisi `.wrangler/state` altında tutulur ve Worker
yeniden başlatıldığında korunur. Sıfırdan başlamak için `.wrangler` klasörünü
silebilirsiniz.

## Cloudflare'e dağıtım

Proje Cloudflare Workers üzerinde yayındadır:

- **https://canlialtin.org**
- **https://www.canlialtin.org**

`wrangler.jsonc` içinde Worker adı, gerçek `AYARLAR_KV` namespace kimliği,
`SettingsStore` ve `PriceHub` Durable Object binding'leri/migration'ları ve özel
alan adları tanımlıdır. `workers_dev` ve önizleme URL'leri kapalıdır; site
yalnızca özel alan adlarından sunulur. `migrations` içindeki `v1` kaydı SQLite
tabanlı `SettingsStore` sınıfını, `v2` kaydı SQLite tabanlı `PriceHub` sınıfını
oluşturur; depo ilk açıldığında boşsa mevcut KV ayarları otomatik olarak depoya
kopyalanır.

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
   bölümüne yazın. `SettingsStore` ve `PriceHub` Durable Object'leri için ayrıca
   komut çalıştırmaya gerek yoktur; `durable_objects` ve `migrations` tanımları
   ilk dağıtımda sınıfları otomatik oluşturur.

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

Durable Object deposu ilk kez boş açıldığında:

- Ekran ayarları KV'deki `ayarlar` anahtarından (KV de boşsa `ayarlar.json`
  içeriğinden),
- Kâr oranları KV'deki `kar-oranlari` anahtarından (yoksa
  `kar-oranlari.json` veya `ayarlar.json` içindeki `margins` alanından)

okunur ve depoya yazılır. Sonraki tüm okuma/yazmalar Durable Object üzerinden
yapılır; her kayıt KV'ye de eşlenir. `ayarlar.json` yalnızca yedek/varsayılan
olarak kalır.

## Uç noktalar

| Adres | Yöntem | Açıklama |
| --- | --- | --- |
| `/` | GET | Canlı fiyat ekranı |
| `/admin` | GET | Yönetim paneli (giriş korumalı) |
| `/admin/login` | GET | Yönetim giriş sayfası |
| `/api/prices` | GET | Güncel fiyatlar (ayarlar uygulanmış, JSON) |
| `/api/prices.json` | GET | `/api/prices` ile aynı |
| `/api/prices.csv` | GET | Excel uyumlu CSV (`seyhmus-fiyat.csv`) |
| `/api/settings` | GET | Kayıtlı ekran ayarları (Durable Object); ilk açılış/bağlantı kopması yedeği ve dış okumalar için |
| `/api/ayarlar` | GET | `/api/settings` ile aynı |
| `/api/ayarlar` | POST | Ayarları kaydet (oturum gerekir) |
| `/api/kar-oranlari` | GET | Kâr oranları (Durable Object) |
| `/api/kar-oranlari` | POST | Kâr oranlarını kaydet (oturum gerekir) |
| `/api/admin/login` | POST | Giriş |
| `/api/admin/logout` | POST | Çıkış |
| `/api/admin/session` | GET | Oturum durumu |
| `/api/admin/config` | GET | Ayarları oku (oturum gerekir) |
| `/api/admin/config` | POST | Ayarları kaydet (oturum gerekir) |
| `/ws` | GET | WebSocket aktarımı: isteği tekil `PriceHub` Durable Object'ine yönlendirir; upstream'e tek bağlantı açıp fiyatları ve ayar mesajlarını (`{ "type": "settings", "data": ... }`) tüm bağlı ekranlara dağıtır |
| `/ws-settings` | GET | Eski ayar WebSocket kanalı (uyumluluk için): bağlantıda ve her kayıtta `SettingsStore`'dan güncel ayarları push eder; ön yüz artık kullanmaz |
| `/api/stream` | GET | SSE desteklenmez; canlı akış `/ws` WebSocket aktarımından alınır (501) |

JSON örneği:

```json
{
  "status": "connected",
  "title": "FİYAT EKRANI",
  "announcement": "",
  "phone": "",
  "instagram": "",
  "x": "",
  "maps": "",
  "names": {},
  "bilezik": {
    "bidMultiplier": 0.908,
    "askMultiplier": 0.93
  },
  "footnotes": {
    "BILEZIK22": "İşçilik dahildir"
  },
  "lastUpdate": "2026-12-14T18:35:36.000Z",
  "prices": [
    {
      "code": "BILEZIK22",
      "category": "KUYUMCU",
      "description": "22 Ayar Bilezik",
      "bid": 4522.0216,
      "ask": 4650.0744,
      "rawBid": 4980.2,
      "rawAsk": 5000.08,
      "hasBidOffset": 0,
      "hasAskOffset": 0,
      "bidTL": 0,
      "askTL": 0,
      "time": "2026-12-14T16:35:35.9+03:00",
      "change": 0.12,
      "synthetic": true,
      "baseBid": 4980.2,
      "baseAsk": 5000.08,
      "bidMultiplier": 0.908,
      "askMultiplier": 0.93
    },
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
- **Kayan yazı (duyuru)** alanına istediğiniz uzunlukta bir duyuru
  yazabilirsiniz; karakter sınırı yoktur (fazla boşluklar ve satır sonları tek
  boşluğa indirilir). Kaydettiğinizde metin fiyat panellerinin üstünde sağdan
  sola akar; boş bırakırsanız şerit gizlenir ve ekran normal görünür.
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
  Hemen altındaki **Dipnot (isteğe bağlı)** alanına yazdığınız metin (en fazla
  120 karakter) ürün adının altında küçük yazıyla görünür; boş bırakırsanız
  dipnot gösterilmez. Satır sonları ve fazla boşluklar tek boşluğa indirilir,
  metin HTML olarak yorumlanmaz.
- **22 Ayar Bilezik çarpan ayarı** kartından veya ürün satırındaki **Alış
  çarpanı** / **Satış çarpanı** alanlarından çarpanları değiştirebilirsiniz.
  Varsayılanlar alış için `0.908`, satış için `0.930`'dır; virgüllü giriş
  (`0,908`) da kabul edilir. Alanlar birbiriyle senkron çalışır ve has altın
  fiyatı/ofseti/kârı değiştiğinde önizleme anında güncellenir. `BILEZIK22`
  satırındaki **Has alış / Has satış** değerleri, nihai has altın fiyatını
  (ofset ve TL kâr uygulanmış hali) gösterir.
- **Has altın (GAU/TRY)** için alış ve satış fiyatı ayarlarını ayrı ayrı
  yapabilirsiniz. `-10 / -1 / +1 / +10` düğmeleriyle veya TL değeri yazarak
  fiyatı artırıp düşürebilirsiniz.
- Ürün bazında **alıştan düşülecek TL** ve **satışa eklenecek TL**
  tutarlarını girebilirsiniz:
  - Alışa `100` yazarsanız ürünün alış fiyatı 100 TL düşer.
  - Satışa `150` yazarsanız ürünün satış fiyatı 150 TL artar.
- Değişiklikler panelin altındaki **Kaydet** butonuyla güçlü tutarlı Durable
  Object deposuna yazılır ve `/ws` WebSocket kanalı üzerinden
  `{ "type": "settings", "data": ... }` mesajıyla tüm açık ekranlara anında
  yayınlanır. Aynı tarayıcıdaki açık sekmeler `BroadcastChannel` ile de senkron
  kalır; `/api/settings` yalnızca sayfa açılışında bir kez ve `/ws` bağlantısı
  kopukken 30 saniyede bir yedek olarak okunur. Kayıtlar KV'ye yedek olarak
  eşlenir; okuma/yazma kritik yolu KV'nin bölgesel gecikmesine bağlı değildir.
- Masaüstünde (1200 px ve üzeri genişlik) ana ekran, pencere genişliği ve
  yüksekliğine göre %130–%380 arasında ölçeklenir; yönetim paneli %130 ölçekle
  gösterilir.

Hesaplama sırası:

1. Has altın için alış/satış ofseti eklenir.
2. Ürünün alış TL kârı düşülür, satış TL kârı eklenir.
3. Negatif fiyat oluşmaması için sonuç en az `0` olarak sınırlandırılır.
4. `BILEZIK22` (22 Ayar Bilezik) sentetik ürünü, has altının 2. adımdan sonraki
   nihai alış/satış fiyatı üzerinden hesaplanır:
   - alış = nihai has alış × `bilezik.bidMultiplier`
   - satış = nihai has satış × `bilezik.askMultiplier`

Kâr uygulanmış fiyatlar `/api/prices` içinde `bid`/`ask`, ham piyasa
fiyatları `rawBid`/`rawAsk` alanlarında döner. `BILEZIK22` kaydında ayrıca
`synthetic: true`, `baseBid`/`baseAsk` (esas alınan nihai has fiyatları),
`bidMultiplier`/`askMultiplier` alanları bulunur; `rawBid`/`rawAsk` da esas
alınan has fiyatlarını taşır. Ürün akışta `GAUTRY` kaydının hemen ardından
gelir; ekranda masaüstünde `GRAM ALTIN` panelinin en üstüne taşınır, mobilde
`HAS ALTIN` ile `ÇEYREK` arasındaki sırada kalır. Besleme sırası `/api/prices`
ve CSV çıktısında da korunur.

## Durable Object ve Workers KV yapısı

`SettingsStore` Durable Object'i (SQLite tabanlı, `SETTINGS_STORE` binding'i)
ayarların ve kâr oranlarının tek doğruluk kaynağıdır ve güçlü tutarlılık
sağlar. Depo içindeki anahtarlar:

| Anahtar | İçerik |
| --- | --- |
| `settings` | Başlık, `announcement` (kayan yazı), `phone`, `instagram`, `x`, `maps`, has ofsetleri, ürün adları, `bilezik` çarpanları (`bidMultiplier`/`askMultiplier`), ürün `footnotes` dipnotları ve `margins` |
| `rates` | Ürün bazında `bidTL` / `askTL` kâr oranları |

Workers KV (`AYARLAR_KV`) aşağıdaki anahtarlar için yedek/geri dönüş ve
yardımcı veri deposu olarak kullanılır:

| Anahtar | İçerik |
| --- | --- |
| `ayarlar` | Durable Object'teki ayarların yedek kopyası |
| `kar-oranlari` | Durable Object'teki kâr oranlarının yedek kopyası |
| `login-failures/<sha256>` | Giriş denemesi sayacı (15 dakika TTL) |

Ayarlar kaydedilirken Durable Object içindeki `settings` ve `rates` birlikte
güncellenir, ardından KV'deki `ayarlar` ve `kar-oranlari` anahtarlarına
eşlenir. Durable Object kullanılamazsa API'ler KV yedeğine düşer. Kayıt
yoksa varsayılanlar proje kökündeki JSON dosyalarından okunur.

`PriceHub` Durable Object'i (SQLite tabanlı, `PRICE_HUB` binding'i) `/ws`
isteklerini `global-price-hub` adlı tek örnekte toplar. Bağlı ziyaretçileri
bellekte bir `Set` içinde tutar, upstream WebSocket'ine tek bağlantı açar ve
gelen her fiyat mesajını `lastMessage` olarak saklayıp tüm istemcilere dağıtır.
Worker'daki ayar kaydetme rotaları (`/api/ayarlar`, `/api/admin/config`,
`/api/kar-oranlari`) ayarları `SettingsStore`'a ve KV'ye yazdıktan sonra güncel
ayar JSON'unu `PriceHub` örneğindeki `/internal/broadcast-settings` dahili ucuna
iletir; `PriceHub` bunu `lastSettings` olarak saklar ve bağlı tüm istemcilere
`{ "type": "settings", "data": settings }` biçiminde hemen dağıtır. Yeni
bağlanan istemciye `lastMessage` (fiyatlar) ve `lastSettings` (ayarlar) varsa
beklemeden gönderilir; upstream bağlantısı koparsa en az bir istemci varken 1
saniye sonra yeniden bağlanılır; son istemci ayrıldığında upstream bağlantısı
kapatılır. Ayar yayını upstream bağlantısı açmaz.

## Güvenlik

- Yönetim kullanıcı adı, şifresi ve oturum anahtarı yalnızca ortam
  değişkenlerinden / Worker secret'larından okunur; depoda tutulmaz.
- Oturum çerezi (`seyhmus_admin`) `HttpOnly`, `SameSite=Strict` ve HTTPS'te
  `Secure` olarak gönderilir. Oturumlar 12 saat geçerlidir ve HMAC-SHA256 ile
  imzalanır. Çerez adı değiştiği için eski oturumlarda yeniden giriş gerekir.
- 8 hatalı giriş denemesinden sonra ilgili IP 5 dakika kilitlenir. Sayaç
  Workers KV'de tutulur.
- Yönetim API'leri oturum çerezi olmadan 401 döndürür.
- `/ws` yalnızca aynı kaynaktan veya izinli alan adlarından
  (`https://canlialtin.org`, `https://www.canlialtin.org`; yerel geliştirmede
  loopback adresleri) gelen ve `Origin` başlığı taşıyan WebSocket
  yükseltmelerini kabul eder; diğer istekler 403 döner. Bu, tarayıcıdaki başka
  sitelerin aktarımı sayfalarına gömmesini engeller; tarayıcı geliştirici
  araçlarında görünen adresi gizlemez.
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
│   ├── price-hub.js        # PriceHub Durable Object (tek upstream + ayar yayını)
│   ├── rate-limit.js       # KV tabanlı giriş denemesi sınırı
│   ├── session.js          # Web Crypto oturum çerezi
│   ├── settings-store.js   # SettingsStore Durable Object (ayar deposu + /ws-settings)
│   ├── store.js            # Durable Object istemcisi / KV geri dönüşü
│   └── settings.js         # Ayar doğrulama, KV yedeği ve varsayılanlar
├── ayarlar.json            # Varsayılan ekran ayarları
├── kar-oranlari.json       # Varsayılan/eski kâr oranları
├── fetch-prices.mjs        # Node CLI: tek seferlik fiyat/CSV aracı
├── wrangler.jsonc          # Worker + Assets + Durable Objects + KV yapılandırması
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

1. Tarayıcıdaki `feed.js`, aynı alan adındaki `/ws` ucuna bağlanır. Worker bu
   isteği `env.PRICE_HUB.idFromName("global-price-hub")` ile tekil `PriceHub`
   Durable Object'ine yönlendirir. `PriceHub` upstream WebSocket akışına tek
   bağlantı açar ve gelen mesajları tüm bağlı ekranlara dağıtır; istemcilerin
   IP, Origin ve çerez bilgilerini upstream'e göndermez, istemciden gelen
   mesajları da iletmez. `feed.js` gelen fiyat listesini normalize eder.
   Değişim formülü `(1 - eski / yeni) * 100` şeklindedir; yüzde değeri
   arayüzde gösterilmez, yalnızca satır vurgusunda kullanılır.
2. `feed.js` aynı `/ws` bağlantısında iki tür mesajı ayırt eder: upstream fiyat
   dizilerini ve `{ "type": "settings", "data": ... }` ayar mesajlarını. Başlık,
   iletişim/sosyal medya/harita adresleri, ürün adları, dipnotlar, has ofsetleri,
   22 Ayar Bilezik çarpanları ve TL kârları ayar mesajı geldiğinde fiyatlara ve
   üst çubuktaki ikon butonlara anında uygulanır. `BILEZIK22` satırı istemcide
   has altının nihai fiyatından hesaplanır; ekran genişliği eşiği aşıldığında
   panel sırası yeniden düzenlenir. Sayfa açılışında bir kez `/api/settings`
   okunur; `/ws` bağlantısı açıkken polling yapılmaz, bağlantı kopukken 30
   saniyelik seyrek yedek devreye girer.
3. Worker, `/api/prices` ve CSV isteklerinde upstream WebSocket'e kısa süreli
   bir bağlantı açar; sonuç 2 saniye önbelleklenir.
4. `/admin` ve `/api/admin/config` oturum çereziyle korunur; giriş
   `/api/admin/login` üzerinden yapılır.
5. Ayarlar güçlü tutarlı `SettingsStore` Durable Object'ine yazılır, KV'ye
   yedek olarak eşlenir ve `PriceHub` üzerinden `/ws` kanalına
   `{ "type": "settings", "data": ... }` olarak iletilir. Depo ilk kez boşsa
   KV'deki kayıtlardan, o da boşsa `ayarlar.json` ve `kar-oranlari.json`
   varsayılanlarından tohumlanır.
6. Upstream sunucu, Worker'ın kendi adına açtığı bağlantıyı görür; bağlantının
   tamamen görünmez olması teknik olarak mümkün değildir. Gizleme, ziyaretçi
   IP'si / Origin'i / çerezleri ve tarayıcı parmak izi açısından geçerlidir.

## Notlar

- Fiyat akışı herkese açıktır ancak veriler bilgi amaçlıdır; yatırım
  tavsiyesi değildir.
- Bu proje resmî bir uygulama değildir; herhangi bir kuyumcu veya fiyat
  sağlayıcısıyla bağlantılı değildir. Veriyi kullanırken ilgili mevzuata ve
  kullanım koşullarına uyunuz.
- Upstream adresi değişirse `wrangler.jsonc` içindeki `UPSTREAM_URL`
  değişkenini veya `fetch-prices.mjs` içindeki `UPSTREAM` sabitini
  güncelleyin.
- Arayüz koyu tema + altın rengi görünümle tasarlanmıştır; logo ve marka
  görselleri kullanılmaz.
