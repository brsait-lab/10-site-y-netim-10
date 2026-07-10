# SECURITY.md — Güvenlik Referansı

> **Forensic Audit doğrulandı (10 Temmuz 2026).** Bu doküman yalnızca çalışan kod (`artifacts/api-server/src`) ve doğrulanmış güvenlik mekanizmalarından üretilmiştir. Kodda karşılığı olmayan hiçbir güvenlik önlemi "mevcut" olarak yazılmaz — bu tür maddeler yalnızca ilgili bölümde veya Bölüm 11'de **Planned** olarak işaretlenir. **Repository tek gerçek kaynaktır.**

Son güncelleme: 10 Temmuz 2026
Versiyon: 1.0 — **Taslak, kullanıcı incelemesi bekleniyor**

---

# 1. Security Overview

## Güvenlik Yaklaşımı
* Sistem, **defense-in-depth** (katmanlı savunma) yaklaşımını uygular: her istek sırasıyla (1) kimlik doğrulama (`requireAuth`), (2) rol kısıtlaması (`blockRoles`/`requireRole`), (3) route-içi manuel sahiplik/tenant kontrolü, (4) gerekiyorsa abonelik kontrolü (`requireActiveSubscription`) katmanlarından geçer.
* Fail-fast prensibi: `src/lib/secrets.ts` içindeki `validateAllSecrets()`, production ortamında zayıf/eksik kritik secret varsa uygulamanın **başlamasını engeller**. Development'ta yalnızca uyarı verip built-in fallback değerlerle devam eder.
* Hata yönetiminde "sessiz başarısızlık" yoktur — yakalanmamış hatalar merkezi middleware'de loglanır ve generic bir mesajla (`"Sunucu hatası. Lütfen tekrar deneyin."`) 500 döner; hiçbir stack trace veya iç detay client'a sızmaz.

## Source of Truth İlkesi
* Bu doküman ve diğer tüm proje dokümanları (ARCHITECTURE.md, DATABASE.md, API.md, BUSINESS_RULES.md), **repository'deki çalışan kodu** tek gerçek kaynak olarak kabul eder.
* Güvenlik iddiaları asla dokümantasyon veya yorum satırlarından değil, doğrudan middleware/route/lib kodundan doğrulanır. Bir önlem koda yansımamışsa "Planned" olarak işaretlenir, asla "mevcut" sayılmaz.

## KVKK Yaklaşımı
* KVKK uyumu, sistemin **tasarım seviyesinde** ele alındığı alanlar: rıza takibi (`consentGiven/consentAt/consentVersion`), mesaj içi otomatik hassas veri maskeleme, IBAN şifreleme, log'larda PII minimizasyonu.
* Ancak KVKK'nın tüm boyutları (örn. "unutulma hakkı" kapsamında kalıcı silme, veri taşınabilirliği, tam anonimleştirme) kod seviyesinde tam olarak implement edilmemiştir — bu farklar Bölüm 7'de açıkça ayrıştırılmıştır.

---

# 2. Authentication

## JWT Yapısı
* Kütüphane: `jsonwebtoken`. İmzalama anahtarı: yalnızca `JWT_SECRET` (kod yorumu: "SESSION_SECRET is no longer a fallback" — `SESSION_SECRET` artık JWT imzalamada kullanılmıyor, ayrı bir amaç için ayrılmıştır).
* Payload (`AuthUser`): `{ userId, role, siteId, email, sessionVersion }`.
* Production'da `JWT_SECRET` tanımlı değilse uygulama **başlangıçta hata fırlatır** (`throw new Error("[AUTH] JWT_SECRET is required in production.")`).
* Development'ta tanımlı değilse sabit bir fallback anahtar (`"dev-jwt-secret-change-me-before-prod!!"`) kullanılır ve konsola uyarı yazılır.

## Session Modeli
* Sunucu-taraflı klasik session/cookie mekanizması **yoktur** — sistem tamamen **stateless JWT** ile çalışır.
* `sessionVersion` alanı, DB'deki `User.sessionVersion` ile karşılaştırılarak sunucu-taraflı geçersiz kılma (revocation) sağlar: `requireAuth` her istekte kullanıcıyı DB'den çekip `decoded.sessionVersion !== user.sessionVersion` ise `401` döner.
* `sessionVersion` şu an yalnızca **admin devri** (`POST /users/:id/transfer-admin`) sırasında eski admin için artırılır — bu, kod-doğrulanmış tek "zorla oturum sonlandırma" tetikleyicisidir. Kullanıcı bazlı manuel "tüm cihazlardan çıkış yap" endpoint'i kodda bulunmamaktadır.

## Token Ömrü
* `expiresIn: "30d"` — token 30 gün geçerlidir. Refresh token mekanizması **yoktur**; süre dolduğunda kullanıcı yeniden `login` olmak zorundadır.

## Session Invalidation
* Soft-delete edilmiş (`deletedAt` dolu) bir kullanıcının token'ı, `requireAuth` içindeki DB kontrolü ile anında geçersiz sayılır (`401`, "Hesap bulunamadı veya silinmiş.") — token süresi dolmamış olsa dahi.
* `sessionVersion` uyuşmazlığı → `401`, "Oturum sonlandırıldı. Lütfen tekrar giriş yapın."
* Token'ın kendisi bir blacklist/denylist'e eklenmez (stateless JWT yaklaşımı gereği); geçersiz kılma yalnızca DB seviyesindeki `sessionVersion`/`deletedAt` kontrolüyle yapılır.

## Password Politikası
* Hashleme: `bcrypt`, **10 round** (`BCRYPT_ROUNDS = 10`, `src/lib/auth.ts`).
* **Şifre karmaşıklığı (minimum uzunluk, özel karakter zorunluluğu vb.) için kod seviyesinde herhangi bir validasyon bulunamamıştır** — `register` route'unda yalnızca `password` alanının varlığı kontrol edilir, içerik/karmaşıklık kuralı yoktur. *(Planned)*
* Şifre sıfırlama (forgot-password / reset-password) akışı kodda **mevcut değildir**. *(Planned)*

---

# 3. Authorization

## `requireAuth`
* `src/middlewares/requireAuth.ts` — `Authorization: Bearer <token>` header'ını zorunlu kılar, token'ı doğrular, kullanıcıyı DB'den çekip `deletedAt`/`sessionVersion` kontrolü yapar, başarılıysa `req.authUser`'ı doldurur.
* Header eksikse `401` ("Yetkilendirme başlığı eksik."); token geçersiz/süresi dolmuşsa `401` ("Geçersiz veya süresi dolmuş token.").

## `requireRole` / `blockRoles`
* `src/middlewares/requireRole.ts` — iki tamamlayıcı yardımcı:
  * `requireRole(...allowedRoles)`: yalnızca listedeki rollere izin verir (whitelist).
  * `blockRoles(...blockedRoles)`: listedeki rolleri engeller, geri kalan tüm rollere izin verir (blacklist).
* Her iki middleware de `requireAuth`'tan **sonra** zincire eklenmelidir (kod yorumu ile belgelenmiştir); `req.authUser.role` üzerinden çalışır.
* Yetkisiz erişimde her ikisi de `403` ("Bu işlem için yetkiniz bulunmuyor.") döner.

## Rol Bazlı Erişim Matrisi

Ayrıntılı matris API.md (Bölüm 4) ve BUSINESS_RULES.md (Bölüm 2)'de belgelenmiştir. Güvenlik açısından kritik olan kod-doğrulanmış özet:

| Kısıt | Uygulama |
|---|---|
| Finansal endpoint'ler (`/payments`, `/user-payments`, `/expenses`) | `security` rolü tamamen engellidir (`blockSecurity`/`blockRoles`) |
| Bildirim gönderme (`POST /notifications`) | `merchant` rolü tamamen engellidir |
| Sohbet başlatma (`POST /chats`) | `merchant` rolü engellidir |
| Onay/red/manuel-tahsilat işlemleri (`/user-payments/:id/approve|reject|manual-pay`) | yalnızca `admin` |
| Kullanıcı silme, admin devri (`DELETE /users/:id`, `/transfer-admin`) | yalnızca `admin` |
| Site ayarları güncelleme (`PATCH /sites/:id`) | yalnızca `admin`, yalnızca kendi sitesi |
| `contractor` rolüne özgü ek kısıtlama | **Yoktur** — genel `blockRoles` listelerinde adı geçmediği durumlarda resident'a benzer geniş erişime sahiptir (bkz. BUSINESS_RULES.md Bölüm 2) |

---

# 4. Multi-Tenant Security

## Site İzolasyonu
* Her authenticated istek, JWT içindeki `siteId`'yi taşır; tüm Prisma sorguları bu `siteId` ile filtrelenir (`users.ts`, `payments.ts`, `expenses.ts`, `notifications.ts`, `packages.ts`, `sites.ts` route dosyalarında tutarlı biçimde doğrulanmıştır).
* **Admin dahil hiçbir rol başka bir sitenin verisine erişemez** — `GET /users/:id`, `GET /sites/:id`, `PATCH /sites/:id` gibi endpoint'lerde hedef kaydın `siteId`'si `authUser.siteId` ile eşleşmiyorsa `403`/`404` döner.

## Veri İzolasyonu
* **`siteId`, hiçbir yazma isteğinde (`POST`/`PATCH`) request body'sinden okunmaz — her zaman JWT'den türetilir.** Bu, en kritik IDOR/tenant-sızıntısı önlemidir (kod yorumu: "GÜVENLİK: siteId token'dan alınır, body'den değil", `packages.ts`).
* Kaynak bazlı erişimde, kayıt DB'den çekildikten sonra `resource.siteId !== authUser.siteId` kontrolü yapılır (örn. `chats.ts`, `packages.ts`, `vendor-requests`) — bu, doğrudan ID tahmin ederek başka siteye ait kaynağa erişimi engeller.

## Tenant Sınırları
* **Merchant istisnası:** `merchant` rolü `siteId: "global"` ile çalışır — herhangi bir spesifik siteye bağlı değildir, bu nedenle site-bazlı kullanıcı listeleme gibi endpoint'lere erişemez ancak `vendor-requests` üzerinden birden fazla site ile (talep bazında) etkileşebilir. Bu, tasarım gereği tek istisnadır ve tüm ilgili route'larda (`vendors.ts`) tutarlı şekilde ele alınmıştır.
* Cross-tenant veri sızıntısına karşı otomatik test/guard (örn. bir entegrasyon testi seti) kod tabanında **bulunamamıştır** — izolasyon yalnızca route-seviyesi manuel kontrollerle sağlanmaktadır. *(Not: sistematik otomatik regresyon testi Planned sayılabilir.)*

---

# 5. API Security

## Rate Limiting
* `express-rate-limit` ile küresel ve endpoint-bazlı limitler uygulanır (`src/lib/rateLimiters.ts`, `src/app.ts`):

| Kapsam | Limit |
|---|---|
| Global (tüm `/api`) | 200 istek / 15 dakika (IP bazlı) |
| `/api/auth/login`, `/api/auth/register` | 5 istek / dakika |
| `/api/sites/lookup` | 10 istek / dakika |
| `/api/messages` | 30 istek / dakika |
| `/api/notifications` | 20 istek / dakika |
| `/api/user-payments`, `/api/payments` | 10 istek / dakika |
| `/api/upload` | 10 istek / dakika |
| `/api/vendor-requests` | 10 istek / dakika |

* Ayrıca uygulama-seviyesi (rate-limit dışı) bir gürültü koruması: `resident` rolü `noise` tipi bildirimi aynı hedefe günde yalnızca 1 kez gönderebilir (`429` ile reddedilir).

## Validation / Zod / Input Doğrulama
* **`zod` yalnızca `GET /api/healthz` endpoint'inde (`HealthCheckResponse` şeması, `@workspace/api-zod` paketi) kullanılmaktadır.**
* **İş route'larının (auth, users, payments, expenses, notifications, chats, messages, packages, vendors, sites, upload) hiçbirinde sistematik bir zod/şema tabanlı request body validasyonu bulunamamıştır.** Doğrulama, her route içinde elle yazılmış koşullarla yapılır (örn. `if (!body.title?.trim())`, zorunlu alan kontrolleri).
* Bu, kod tabanında doğrulanmış bir **tutarsızlıktır**: validasyon route'lar arasında derinlik ve tutarlılık açısından farklılık gösterir. Sistematik zod şema validasyonunun tüm mutasyon endpoint'lerine yaygınlaştırılması *(Planned)* olarak işaretlenir.
* Tip güvenliği yalnızca derleme zamanı TypeScript tipleriyle (`req.body as {...}`) sağlanır — bu, **çalışma zamanı doğrulaması değildir**; body'de fazladan veya beklenmeyen tipte alan gönderilmesi çoğu route'ta engellenmez.

## HTTP Hata Yönetimi
* `helmet()` — güvenlik header'ları (XSS koruması, `X-Content-Type-Options`, vb. helmet varsayılanları) tüm isteklere uygulanır.
* `cors()` — **varsayılan (parametresiz) yapılandırma ile** kullanılır; bu, tüm origin'lere izin veren (`Access-Control-Allow-Origin: *` benzeri) permissive bir CORS politikasıdır. Origin whitelist'i veya credentials kısıtlaması kod seviyesinde tanımlanmamıştır. *(Sıkılaştırma Planned olarak değerlendirilebilir.)*
* Global hata middleware'i (`app.ts`), tüm yakalanmamış hataları `pino` logger'a (requestId/userId/siteId/role context'i ile) yazar ve client'a yalnızca generic `{ message: "Sunucu hatası. Lütfen tekrar deneyin." }` (`500`) döner — `stack` yalnızca `NODE_ENV !== "production"` iken loglanır, response body'sine **hiçbir zaman** dahil edilmez.
* Observability: `pinoHttp` her isteği `requestId` (randomUUID), `userId/siteId/role` (varsa) ile loglar; `customLogLevel` 5xx→error, 4xx→warn, diğer→info olarak sınıflandırır.

---

# 6. Database Security

## Prisma
* Tüm veritabanı erişimi Prisma ORM üzerinden yapılır (`src/lib/prisma.js`); ham SQL sorgusu (`$queryRaw`/`$executeRaw`) kullanımı route dosyalarında **bulunamamıştır**.

## SQL Injection Koruması
* Prisma'nın parametreli sorgu üretimi, tüm CRUD işlemlerinde SQL injection'a karşı yapısal koruma sağlar. Ham SQL kullanılmadığı için bu vektör kod tabanında **aktif olarak kapalıdır** (koruma "eklenmiş" değil, mimari gereği yoktur).

## Soft Delete
* Kalıcı silme yerine tutarlı biçimde soft-delete kullanılır: `User.deletedAt`, `Payment.cancelledAt`, `UserPayment.status = "cancelled"`, `Expense.cancelledAt`, `Site.deletedAt`.
* Hiçbir route dosyasında `prisma.<model>.delete(...)` (gerçek silme) çağrısı **bulunamamıştır** — tüm "silme" işlemleri update operasyonlarıdır.

## Audit Log
* `src/lib/audit.ts` — `addAuditLog()` merkezi yardımcı fonksiyonu, `PaymentAuditLog` tablosuna yazar. Model adı "Payment" olsa da kapsam geneldir: finansal işlemler + `user_deleted`, `admin_transfer`, `expense_created/cancelled`, `package_received/delivered`, `notification_sent`, `vendor_request_created/updated`.
* Audit fonksiyonu, bir Prisma transaction client (`Prisma.TransactionClient`) kabul edebilir — bu, kritik işlemlerin (örn. ödeme oluşturma) audit kaydıyla birlikte **atomik** olarak yazılmasını sağlar.
* Audit log kayıtları için ayrı bir silme/temizleme endpoint'i **yoktur** — kayıtlar kalıcıdır (append-only).

## Transaction Kullanımı
* Kritik çok-adımlı işlemler Prisma `$transaction` içinde atomik olarak yürütülür — doğrulanmış örnek: `POST /payments` (Payment + N adet UserPayment + AuditLog tek transaction'da oluşturulur, kod: `payments.ts`).
* `DELETE /payments/:id` (soft-cancel + bağlı UserPayment'ların toplu güncellenmesi) de atomik olarak işlenir.

---

# 7. KVKK

## Kişisel Veriler
* Toplanan kişisel veri alanları: `name, email, phone, unitNo/block/tower/villaNo/floor/officeNo, plates, businessName/Address/Description, latitude/longitude, iban` (site bazında), mesaj içerikleri.
* **Uygulanmış:** `User.consentGiven/consentAt/consentVersion` alanları rıza takibi için kullanılır; `POST /users/:id/kvkk-consent` yalnızca kendi hesabı için çağrılabilir (`403` başkası adına).

## Veri Saklama
* Rıza kaydı, versiyon (`consentVersion`, default `"v1.0"`) ile birlikte saklanır — hangi rıza metnine onay verildiği izlenebilir.
* Ayrı bir "veri saklama süresi / otomatik silme" politikası (örn. X yıl sonra otomatik anonimleştirme) kod seviyesinde **bulunamamıştır**. *(Planned)*

## Anonimleştirme
* **Uygulanmış (kısmi):** Mesajlarda otomatik hassas veri maskeleme — `maskSensitiveInfo()` (`messages.ts`), telefon/e-posta/IBAN kalıplarını `***...***` ile değiştirir. Bu, gönderenin kimliğini değil, mesaj **içeriğindeki** hassas veriyi maskeler.
* **Uygulanmamış:** Gönderen kimliğinin (`fromUserId`) kendisinin anonimleştirilmesi hiçbir modelde yoktur. Özellikle "gürültü şikayeti" (`type: "noise"`) bugün normal `Notification` modelini kullanır ve `fromUserId` alanı **doldurulur** — yani gönderen anonim değildir. Gerçek anonim `NoiseComplaint` modeli *(Planned)*.
* IBAN, DB'de düz metin olarak **saklanmaz** — AES-256-GCM ile şifrelenir (bkz. Bölüm 9/altyapı: `src/lib/ibanCrypto.ts`), yalnızca yetkili rol/site eşleşmesinde çözülüp döndürülür.

## Silme Politikası
* Kullanıcı/ödeme/gider/site silme işlemleri **soft-delete**'tir; KVKK'nın "unutulma hakkı" kapsamında beklenen **gerçek/kalıcı silme veya tam anonimleştirme akışı kod seviyesinde implement edilmemiştir**. *(Planned)*
* Bir kullanıcının kendi verisini dışa aktarma (veri taşınabilirliği / "data export") endpoint'i **yoktur**. *(Planned)*

---

# 8. File Upload Security

## Upload Doğrulaması
* `POST /api/upload/presigned-url` (`src/routes/upload.ts`) — dosyanın kendisi sunucuya hiç gelmez; yalnızca R2'ye doğrudan yükleme için **presigned URL** üretilir (sunucu dosya içeriğini görmez/depolamaz).
* MIME tipi doğrulaması: yalnızca `image/jpeg, image/jpg, image/png, application/pdf` kabul edilir; listede yoksa `400`.
* Dosya adı verilmişse, uzantı (`.jpg, .jpeg, .png, .pdf`) MIME tipiyle çapraz kontrol edilir; uyuşmazlıkta `400`.

## Dosya Tipleri
* İzin verilen tipler yalnızca: JPEG, PNG, PDF. Diğer tüm tipler (örn. `.exe`, `.svg`, `.zip`, video) reddedilir.

## Boyut Sınırları
* Maksimum dosya boyutu: **10 MB** (`fileSizeBytes` client tarafından bildirilirse sunucu tarafında kontrol edilir; client bildirmezse bu kontrol **atlanır** — gerçek dosya boyutu R2 yükleme anında client-side'da sınırlanır, sunucu doğrulaması yalnızca client'ın beyanına dayanır).

## R2 Mimarisi
* Cloudflare R2, AWS S3 uyumlu SDK (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`) ile kullanılır.
* Presigned URL geçerlilik süresi: **5 dakika (300 saniye)**.
* Nesne anahtarı (object key) yapısı: `receipts/<siteId>/<userId>/<timestamp>-<random-hex>.<ext>` — site/kullanıcı bazlı dizin izolasyonu ve tahmin edilemez dosya adı (rastgele hex) sağlar.
* R2 ortam değişkenleri (`R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL`) eksikse endpoint `503` (`R2_NOT_CONFIGURED`) döner — sessiz başarısızlık yoktur.
* Yükleme endpoint'i rate-limitlidir (10 istek/dakika) ve `security`/`merchant` rolleri engellidir (`blockRoles("merchant", "security")`).

---

# 9. Real-Time Security

## Socket / Polling Mimarisi
* **Kod-doğrulanmış: gerçek bir Socket.IO sunucusu çalışmamaktadır.** `src/index.ts` yalnızca `app.listen()` kullanır; `http.createServer()` + socket.io `Server()` örneği hiçbir yerde oluşturulmamıştır.
* Aktif mekanizma: **HTTP polling** (`PollingChatProvider`, `src/services/ChatService.ts`). `WebSocketChatProvider` sınıfı kodda mevcuttur ama yalnızca kullanılmayan bir **iskelettir** (scaffold) — hiçbir route bu sağlayıcıyı aktive etmez.

## Kimlik Doğrulama
* Polling tabanlı mesajlaşma, her istekte standart `requireAuth` + katılımcı (`ChatParticipant`) kontrolüyle korunur — gerçek zamanlı bir kanal olmadığı için ayrı bir "socket handshake auth" mekanizmasına ihtiyaç yoktur ve **kodda da yoktur**.
* Gerçek Socket.IO aktive edildiğinde JWT tabanlı handshake doğrulaması gerekecektir — bu mekanizma henüz **implement edilmemiştir**. *(Planned)*

## Event Güvenliği
* Bugün sunucu tarafında yayınlanan (`emit`) hiçbir gerçek olay yoktur; `new_message` olayı yalnızca `WebSocketChatProvider` kodunda tanımlıdır ve hiçbir zaman tetiklenmez (aktive edilmediği için).
* Oda (room) bazlı yetkilendirme (`chat:${chatId}` odasına yalnızca katılımcıların join edebilmesi gibi) tasarımı kodda **yorum seviyesinde öngörülmüş ama implement edilmemiştir**. *(Planned — bkz. ROADMAP.md Sprint 8)*

---

# 10. Threat Model

## Mevcut Kodun Koruduğu Tehditler

| Tehdit | Koruma Durumu | Kanıt |
|---|---|---|
| **IDOR** (Insecure Direct Object Reference) | **Korunuyor** | `siteId` her zaman token'dan alınır, asla body'den; kaynak sahipliği/tenant kontrolü her route'ta manuel yapılır (`chats.ts`, `packages.ts`, `payments.ts`, `sites.ts`) |
| **Yetkisiz erişim** | **Korunuyor** | 3 katmanlı yetkilendirme: `requireAuth` + `blockRoles`/`requireRole` + route-içi sahiplik kontrolü |
| **JWT sahteciliği** | **Korunuyor** | HMAC imzalı JWT (`jsonwebtoken`), production'da güçlü secret zorunluluğu (`secrets.ts`, min 32 karakter), `sessionVersion` ile ek geçersiz kılma katmanı |
| **SQL Injection** | **Korunuyor (mimari gereği)** | Tüm erişim Prisma ORM üzerinden; ham SQL sorgusu kod tabanında yok |
| **Brute-force (login)** | **Korunuyor** | `authLimiter` — 5 istek/dakika (IP bazlı) |
| **Hassas veri sızıntısı (loglar)** | **Korunuyor** | Hata loglarında yalnızca `userId/siteId/role/requestId`; `stack` yalnızca dev ortamında; response'a stack asla dahil edilmez |
| **IBAN düz metin sızıntısı** | **Korunuyor** | AES-256-GCM şifreleme, anahtar rotasyon desteği (`IBAN_SECRET_PREV`) |
| **Mesaj içi hassas veri paylaşımı (telefon/e-posta/IBAN)** | **Korunuyor (kısmi)** | `maskSensitiveInfo()` ile otomatik maskeleme — yalnızca mesajlarda, diğer serbest metin alanlarında (örn. bildirim `message` alanı) uygulanmaz |

## Korunmayan veya Planned Olanlar

| Tehdit | Durum |
|---|---|
| **XSS** | Kod tabanında `helmet()` temel HTTP header korumasını sağlar (örn. `X-Content-Type-Options: nosniff`), ancak **input/output sanitization (HTML escaping) hiçbir route'ta implement edilmemiştir.** API JSON döndürdüğü için doğrudan HTML render riski düşüktür, ancak mobil/istemci tarafında kullanıcı girdisi (örn. mesaj içeriği, bildirim metni) render edilirken sanitization sorumluluğu istemciye bırakılmıştır — sunucu tarafında ek bir XSS filtresi **yoktur**. *(Planned — sunucu taraflı içerik temizleme)* |
| **CSRF** | Sistem tamamen `Authorization: Bearer` header tabanlı JWT kullanır (cookie tabanlı oturum yok); bu mimari CSRF'e karşı doğal olarak dirençlidir çünkü tarayıcılar `Authorization` header'ını cross-site isteklerde otomatik eklemez. Bu nedenle klasik CSRF token mekanizmasına **ihtiyaç yoktur ve kodda da yoktur** — mimari gereği risk düşük kabul edilir. |
| **Şifre karmaşıklığı zayıflığı** | Herhangi bir minimum uzunluk/karmaşıklık kuralı kodda yok. *(Planned)* |
| **CORS istismarı** | `cors()` varsayılan/permissive yapılandırmayla kullanılıyor — origin whitelist yok. *(Sıkılaştırma Planned)* |
| **Sistematik input validasyon eksikliği** | Zod yalnızca `/healthz`'de kullanılıyor; diğer route'larda elle yazılmış, tutarsız derinlikte kontrol var. *(Planned — tüm mutasyon endpoint'lerine zod şema doğrulaması)* |
| **Rate limit atlatma (distributed)** | `express-rate-limit` bellek-içi (in-memory) store kullanır (kodda ayrı bir Redis store yapılandırması görülmedi) — çoklu instance/yatay ölçeklenmede limit paylaşılmaz. *(Planned — dağıtık rate limit store)* |
| **Gerçek zamanlı event güvenliği** | Socket.IO çalışmadığı için ilgili tehdit yüzeyi (oda yetkilendirme, event spoofing) şu an **geçerli değil**, ancak aktive edildiğinde yeniden değerlendirilmelidir. *(Planned)* |
| **MFA (çok faktörlü kimlik doğrulama)** | Kodda yok. *(Planned)* |

---

# 11. Security Roadmap

Aşağıdaki maddeler kodda **implement edilmemiştir** ve yalnızca planlama amaçlı listelenmiştir (bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md, ROADMAP.md, BUSINESS_RULES.md Bölüm 10):

* **Gerçek anonim `NoiseComplaint` modeli** — gönderen kimliğinin DB seviyesinde dahi gizlendiği kalıcı model. Bugünkü `type: "noise"` bildirimi `fromUserId` alanını doldurur, anonim değildir. *(Planned — ROADMAP.md Sprint 1)*
* **Contractor proje izolasyonu** — contractor rolünün yalnızca kendi atandığı projeye ait veriye erişebilmesi; bugün contractor genel middleware seviyesinde kısıtlanmamıştır. *(Planned — ROADMAP.md Sprint 2–3)*
* **Push token güvenliği** — push bildirim token'larının (device token) saklanma/rotasyon/iptal güvenliği; mevcut `PushService` altyapısı temel gönderim yapar, token yaşam döngüsü güvenliği (örn. eski/geçersiz token temizliği, token sahiplik doğrulaması) ayrı bir güvenlik katmanı olarak henüz belgelenmemiştir. *(Planned — ROADMAP.md Sprint 7)*
* **MFA (Çok Faktörlü Kimlik Doğrulama)** — kodda hiçbir MFA/OTP mekanizması yoktur. *(Planned — hedef sprint belirlenmedi)*
* **Device Management** — kullanıcının aktif oturum açtığı cihazları görüntüleme/uzaktan çıkış yapma özelliği kodda yoktur (yalnızca tüm cihazları etkileyen tekil `sessionVersion` mekanizması vardır, cihaz bazlı granülerlik yoktur). *(Planned — hedef sprint belirlenmedi)*
* **Security Monitoring** — Sentry entegrasyonu (`@sentry/node`) mevcuttur ve uncaught exception/unhandled rejection/express 500 hatalarını yakalar (PHASE 11 kapsamında implement edilmiştir — bu kısım **Tamamlandı** sayılır). Ancak güvenlik-spesifik izleme (anormal giriş denemesi tespiti, brute-force alarm eşiği, IP reputation kontrolü, otomatik hesap kilitleme) implement edilmemiştir. *(Planned)*

**Kural:** Bu bölümdeki hiçbir madde "aktif güvenlik önlemi" olarak sayılmaz. Bir madde gerçek kodla (middleware/route/servis) doğrulandığında bu bölümden çıkarılıp ilgili sayısal bölüme (2–10) taşınır ve kanıt eklenir.

---

Bu doküman canlıdır. **Her güvenlik geliştirmesi sonrasında güncellenecektir.** Güncelleme kuralları:

1. Yeni bir güvenlik mekanizması eklendiğinde, ilgili bölüme (2–9) kod referansıyla birlikte eklenir.
2. Bölüm 10 (Threat Model) tablosu, yeni korumalar veya yeni tespit edilen açıklarla güncellenir.
3. Bir "Planned" madde gerçek koda dönüştüğünde Bölüm 11'den çıkarılır ve ilgili bölüme taşınır.
4. Versiyon numarası ve "Son güncelleme" tarihi güncellenir.
