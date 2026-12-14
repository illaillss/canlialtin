# Şahap Kuyumcu – Canlı Fiyat Ekranı Kopyası

`https://www.sahapkuyumcu.com/Fiyat-Ekrani` sayfasındaki altın fiyatlarını
canlı olarak çeken küçük bir sunucu ve web arayüzü.

Site Angular ile geliştirilmiş bir uygulamadır; fiyatlar sayfanın HTML'inde
veya bir REST API'de **bulunmaz**. Veri, sitenin bağlandığı aynı WebSocket
akışından anlık olarak push edilir:

```
wss://sslsocket.aifanet.com/5.250.255.173/14002
```

Bu proje iki şekilde çalışır: yerel Node sunucusu akışa bağlanıp SSE ile
dağıtır; Vercel üzerinde ise tarayıcı doğrudan upstream WebSocket akışına
bağlanır. Ek npm paketi gerekmez; tarayıcının yerleşik `WebSocket` istemcisi
kullanılır.

## Gereksinimler

- Node.js 22 veya üzeri (test: Node 24)

## Çalıştırma

```bash
cd sahap-fiyat

npm start
# veya
node server.mjs
```

Tarayıcıda açın: **http://localhost:3000**

Windows'ta `baslat.cmd` dosyasına çift tıklayarak da başlatabilirsiniz;
sunucu açılır ve tarayıcı otomatik olarak fiyat ekranını açar.

Farklı port:

```bash
# Windows PowerShell
$env:PORT=8080; node server.mjs
```

## Yönetim girişi

Yönetim paneli kullanıcı adı ve şifre ile korunur. Giriş bilgileri kaynak
kodda tutulmaz; ortam değişkenlerinden okunur. Yerelde proje klasöründeki
`.env.local` dosyası (git'e dahil edilmez) otomatik yüklenir; yoksa ortam
değişkenlerini kendiniz tanımlayın:

```powershell
$env:ADMIN_USER="kullanici-adi"
$env:ADMIN_PASSWORD="guclu-bir-sifre"
node server.mjs
```

`ADMIN_USER` veya `ADMIN_PASSWORD` tanımlı değilse yönetim paneli girişi
kapalı kalır.

Oturumlar 12 saat geçerlidir. Yerel sunucuda oturum bellekte tutulur;
Vercel'de `SESSION_SECRET` ile imzalanmış HttpOnly çerez kullanılır ve
sunucu tarafında oturum saklanmaz. 8 hatalı denemeden sonra giriş 5 dakika
kilitlenir.

## Uç noktalar

| Adres | Açıklama |
| --- | --- |
| `/` | Canlı fiyat ekranı |
| `/admin` | Yönetim paneli (giriş korumalı) |
| `/admin/login` | Yönetim giriş sayfası |
| `/api/prices` | Güncel fiyatlar (ayarlar uygulanmış, JSON) |
| `/api/prices.csv` | Excel uyumlu CSV (ayarlar uygulanmış) |
| `/api/settings` | Kayıtlı ekran ayarları (JSON) |
| `/api/stream` | Canlı akış (SSE; yalnızca yerel sunucu) |
| `/api/admin/login` | Giriş (POST) |
| `/api/admin/logout` | Çıkış (POST) |
| `/api/admin/session` | Oturum durumu |
| `/api/admin/config` | Ekran başlığı, ürün adları, has ve TL kâr ayarları (oturum gerekir) |

Vercel dağıtımında `/api/stream` yoktur; tarayıcı doğrudan upstream
WebSocket akışına bağlanır.

JSON örneği:

```json
{
  "status": "connected",
  "title": "FİYAT EKRANI",
  "lastUpdate": "2026-12-12T18:35:36.000Z",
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
      "time": "2026-12-12T16:35:35.9+03:00",
      "change": 0.12
    }
  ]
}
```

## Yönetim paneli (`/admin`)

**http://localhost:3000/admin** adresine giriş yaptıktan sonra:

- **Fiyat ekranı başlığını** değiştirebilirsiniz. Başlık, **Kaydet** butonuna
  basıldığında ana ekrana ve tarayıcı sekmesine anında yansır.
- Her ürünün altındaki **Ürün başlığı** alanından o ürün için özel bir ad
  girebilirsiniz. Alanı boş bırakırsanız varsayılan Türkçe ad kullanılır.
- **Has altın (GAU/TRY)** için alış ve satış fiyatı ayarlarını ayrı ayrı
  yapabilirsiniz. `-10 / -1 / +1 / +10` düğmeleriyle veya TL değeri
  yazarak fiyatı artırıp düşürebilirsiniz. Ayarlar yalnızca has altın
  satırına uygulanır. Ürün listesindeki **Has Altın** satırında,
  **Yeni alış / Yeni satış** fiyatlarının yanındaki `− / +` düğmeleriyle
  de fiyatı 1 TL adımlarla değiştirebilirsiniz.
- Ürün bazında **alıştan düşülecek TL** ve **satışa eklenecek TL**
  tutarlarını girebilirsiniz:
  - Alışa `100` yazarsanız ürünün alış fiyatı 100 TL düşer.
  - Satışa `150` yazarsanız ürünün satış fiyatı 150 TL artar.
- **Tümüne Uygula** ile aynı TL tutarını tüm ürünlere uygulayabilir,
  **Sıfırla** ile ürün kârlarını temizleyebilirsiniz.
- Değişiklikler panelin altındaki **Kaydet** butonuyla kaydedilir (yerelde
  `ayarlar.json`, Vercel'de özel Blob deposundaki `settings/<ortam>.json`).
  Kaydet'e basıldığında ana ekrana, JSON/CSV çıktısına anında yansır. Aynı
  tarayıcıdaki açık sekmeler `BroadcastChannel` ile anında, diğer cihazlar en
  geç 1 saniyede güncellenir.
- Masaüstünde (1200 px ve üzeri genişlik) ana ekran ve yönetim paneli %135
  ölçekle gösterilir.

Hesaplama sırası:

1. Has altın için alış/satış ofseti eklenir.
2. Ürünün alış TL kârı düşülür, satış TL kârı eklenir.
3. Negatif fiyat oluşmaması için sonuç en az `0` olarak sınırlandırılır.

Kâr uygulanmış fiyatlar `/api/prices` içinde `bid`/`ask`, ham piyasa
fiyatları `rawBid`/`rawAsk` alanlarında döner. Panelde ürün kodları da
görünür; ana fiyat ekranında varsayılan veya panelden girilen özel ürün adı
gösterilir.

> Yerel panel HTTP üzerinden çalışır. İnternete açarken HTTPS kullanın ve
> güçlü bir yönetim şifresi belirleyin. Vercel dağıtımında HTTPS
> otomatiktir; giriş bilgileri ortam değişkenlerinden okunur.

## Veriyi tek seferlik çekme

```bash
# JSON olarak ekrana yaz
node fetch-prices.mjs

# JSON dosyasına yaz
node fetch-prices.mjs --out fiyatlar.json

# Canlı izle ve her güncellemeyi CSV'ye ekle
node fetch-prices.mjs --watch

# CSV konumunu değiştir
node fetch-prices.mjs --watch --out benim-fiyatlar.csv
```

`--watch` modunda dosyalar `veri/fiyatlar-YYYY-AA-GG.csv` olarak günlük
oluşturulur. CSV'ler `;` ayraçlı, UTF-8 BOM'ludur ve Türkçe Excel'de
doğrudan açılır. Ondalık ayracı virgüldür.

## Mobil / başka cihazdan erişim

Sunucu aynı ağdaki diğer cihazlardan erişilebilir:

```
http://<bilgisayarın-yerel-IP>:3000
```

Windows güvenlik duvarı ilk çalıştırmada izin isteyebilir. Yönetim paneline
de aynı adresten `/admin` yoluyla girilir ve giriş bilgileri sorulur.

## Vercel dağıtımı

Canlı site: **https://www.canlialtin.org**

- Vercel projesi: `canli-pi-yasa`
- Üretim ayarları: Vercel Blob → `settings/production.json`
- Önizleme ayarları: `settings/preview.json`
- Geliştirme ayarları: `settings/development.json`
- `ayarlar.json` yalnızca ilk kurulum varsayılanıdır; canlı ayarlar Blob'da
  tutulur.

Önizleme ve üretim dağıtımı:

```bash
vercel deploy          # önizleme
vercel deploy --prod   # canlı
```

Gerekli ortam değişkenleri: `ADMIN_USER`, `ADMIN_PASSWORD`,
`SESSION_SECRET`, `UPSTREAM_URL`, `BLOB_READ_WRITE_TOKEN`.

Vercel'de kalıcı bir SSE/süreç yoktur; tarayıcı upstream WebSocket'e
doğrudan bağlanır. Bu nedenle fiyat akışı için sunucu tarafında sürekli
çalışan bir bağlantı gerekmez.

Eski üretim dağıtımına dönmek için:

```bash
vercel rollback dpl_BEwDMbidGVhQEYYPMcbaqAtvTXSc
```

## Nasıl çalışıyor?

1. Yerel `server.mjs` açılışta upstream WebSocket'e bağlanır ve otomatik
   yeniden bağlanma (1 sn → 30 sn geri çekilme) uygular. Vercel'de bu
   bağlantıyı tarayıcıdaki `feed.js` kurar.
2. Gelen her mesaj, o anki tüm fiyat listesini içeren bir JSON dizisidir.
   `Code, Category, Bid, Ask, Time` alanları normalize edilir ve sitenin
   kullandığı formülle (`(1 - eski / yeni) * 100`) değişim hesaplanır; yüzde
   değeri arayüzde gösterilmez, yalnızca satır vurgusunda kullanılır.
3. Kayıtlı başlık, ürün adları, has alış/satış ofsetleri ve TL kârları
   fiyatlara uygulanır. Yerelde `ayarlar.json`, Vercel'de Blob'daki ortam
   dosyası kullanılır.
4. Yerelde tarayıcı `/api/stream` üzerinden SSE ile, Vercel'de doğrudan
   upstream WebSocket ile güncellenir; tablolar yenilenir, değişen satırlar
   yeşil/kırmızı yanar.
5. `/admin` ve `/api/admin/config` oturum çereziyle korunur; giriş
   `/api/admin/login` üzerinden yapılır.

## Notlar

- Fiyat akışı herkese açıktır ancak veriler bilgi amaçlıdır; yatırım
  tavsiyesi değildir.
- Bu proje resmî bir uygulama değildir; `sahapkuyumcu.com` ile bağlantılı
  değildir. Veriyi kullanırken sitenin kullanım koşullarına ve mevzuata
  uyunuz.
- Upstream adresi değişirse `server.mjs` / `fetch-prices.mjs` içindeki
  `UPSTREAM` sabitini veya `UPSTREAM_URL` ortam değişkenini güncelleyin.
- Arayüz, sitenin fiyat ekranındaki koyu tema + altın rengi görünümüne
  benzetilmiştir; logo ve marka görselleri kullanılmaz.
- Eski `kar-oranlari.json` dosyası artık kullanılmaz. Yerelde güncel
  ayarlar `ayarlar.json` içinde, Vercel'de Blob deposunda tutulur.
