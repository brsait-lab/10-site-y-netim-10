# API.md — API Envanteri ve Sözleşmeleri

> **Forensic Audit doğrulandı (09 Temmuz 2026).** Bu doküman **yalnızca** `artifacts/api-server/src/routes/*.ts` altındaki gerçek route tanımlarından ve çalışan middleware/servis kodundan üretilmiştir. Kodda karşılığı olmayan hiçbir endpoint burada listelenmez; bu tür maddeler yalnızca Bölüm 6 (Planned API) altında ayrı olarak işaretlenir. **Repository tek gerçek kaynaktır.**

Son güncelleme: 09 Temmuz 2026
Versiyon: 1.0 — **Taslak, kullanıcı incelemesi bekleniyor**

---

## 1. API Overview

### Base URL

Tüm endpoint'ler `/api` prefix'i altında sunulur (bkz. `artifacts/api-server/src/app.ts`, `app.use("/api", router)`).

* Geliştirme: `https://<REPLIT_DEV_DOMAIN>/api`
* Mobil istemci, `getApiUrl()` yardımcı fonksiyonu ile bu base'i çözer (bkz. `artifacts/mobile`).

### Authentication

* Şema: **Bearer JWT** — `Authorization: Bearer <token>` header'ı zorunludur (`requireAuth` middleware, `src/middlewares/requireAuth.ts`).
* Token, `POST /api/auth/login` veya `POST /api/auth/register` ile alınır.
* `GET /api/sites/lookup`, `GET /api/sites`, `GET /api/vendor-categories`, `GET /api/healthz`, `POST /api/auth/login`, `POST /api/auth/register` **herkese açıktır** (auth gerektirmez) — kodda `requireAuth` middleware'i bu route'larda yoktur.
* **Session Hardening:** Her istekte, token içindeki `sessionVersion` alanı veritabanındaki güncel `User.sessionVersion` ile karşılaştırılır. Eşleşmezse `401` döner (`"Oturum sonlandırıldı. Lütfen tekrar giriş yapın."`). Bu, admin devri (`transfer-admin`) sonrası eski token'ı anında geçersiz kılar.

### JWT Yapısı

`src/lib/auth.ts` içindeki `AuthUser` arayüzü:

```ts
interface AuthUser {
  userId: string;
  role: string;        // "admin" | "resident" | "security" | "merchant" | "contractor"
  siteId: string;
  email: string;
  sessionVersion: number;
}
```

* İmzalama: `jsonwebtoken`, `JWT_SECRET` ortam değişkeni ile (production'da zorunlu, dev'de fallback var).
* Geçerlilik süresi: **30 gün** (`expiresIn: "30d"`).
* Şifreleme algoritması: kütüphane varsayılanı (HS256).

### Response Formatı

API'de **tek bir global başarı zarfı (success wrapper) yoktur.** Her route kendi DTO'sunu döner:

* Liste endpoint'leri → doğrudan JSON dizisi (`[...]`).
* Tekil kaynak endpoint'leri → doğrudan JSON nesnesi (`{...}`).
* Bazı mutasyon endpoint'leri (`register`, `delete`, `transfer-admin`, `payments cancel`) → `{ success: boolean, message?: string, ...ek alanlar }` şeklinde açık bir zarf kullanır. Bu tutarsızlık koddan doğrulanmıştır; her endpoint için gerçek response şekli aşağıda ayrı ayrı belirtilmiştir.
* Bazı endpoint'ler boş gövde ile `204 No Content` döner (örn. `DELETE /chats/:id`, `PATCH /notifications/:id/read`).

### Error Formatı

* Route-seviyesi hatalar: `{ "message": "<Türkçe hata mesajı>" }` — tüm route dosyalarında tutarlı.
* Bazı hatalar ek alan taşır: örn. `requireActiveSubscription` → `{ message, subscriptionStatus, planName? }`; upload → `{ message, code: "R2_NOT_CONFIGURED" }` veya `{ message, allowedTypes }`.
* Global (yakalanmamış) hatalar: `app.ts` içindeki error middleware → `{ "message": "Sunucu hatası. Lütfen tekrar deneyin." }`, HTTP 500. Detaylı hata (`stack`) yalnızca `pino` log'una yazılır, response'a asla dahil edilmez.
* Standart HTTP durum kodları: `400` (eksik/geçersiz alan), `401` (auth eksik/geçersiz), `402` (abonelik pasif), `403` (yetkisiz), `404` (bulunamadı), `409` (çakışma — örn. aynı döneme ikinci aidat), `429` (rate limit / günlük gürültü bildirimi limiti), `500` (sunucu hatası), `503` (R2 yapılandırılmamış).

---

## 2 & 3. Endpoint Grupları ve Detayları

> Not: Kullanıcının istediği "Dashboard" grubu için **kodda ayrı bir route dosyası veya endpoint bulunamamıştır.** Bu grup Bölüm 6'da Planned olarak işaretlenmiştir.

### 2.1 Auth (`src/routes/auth.ts`)

#### `POST /api/auth/login`
* **Amaç:** E-posta + şifre + rol ile giriş, JWT üretimi.
* **Yetkili roller:** Herkese açık.
* **Rate limit:** 5 istek/dakika (IP bazlı, `authLimiter`).
* **Request Body:** `{ email: string, password: string, role: string }`
* **Response (200):** `{ user: UserDto, token: string }`
* **Hata kodları:** `400` (alan eksik), `401` (e-posta/şifre/rol hatalı, hesap silinmiş, `pending`, `rejected`).

#### `POST /api/auth/register`
* **Amaç:** Yeni kullanıcı kaydı. Rol'e göre 3 farklı akış: `admin` (yeni site oluşturur), `merchant` (siteId="global"), diğerleri (joinCode ile siteye katılır).
* **Yetkili roller:** Herkese açık.
* **Rate limit:** 5 istek/dakika (`authLimiter`).
* **Request Body (role bağımlı):**
  * Ortak zorunlu: `name, email, password, role, phone`
  * `admin`: + `siteName` (zorunlu), `siteAddress?`, `settlementType?`
  * `merchant`: + `businessName?, businessCategory?, businessDescription?, businessAddress?, latitude?, longitude?, plates?`
  * `resident`/diğer: + `joinCode` (zorunlu), site `settlementType`'a göre `unitNo`/`villaNo`/`officeNo` zorunlu, ayrıca `block?, tower?, floor?, plates?`
* **Response (200):** `{ success: boolean, message: string, user?: UserDto, token?: string }` — **başarısızlıkta da HTTP 200 döner**, ayrım `success: false` alanıyla yapılır (koddan doğrulanmıştır).
* **Hata kodları:** `400` (zorunlu alan eksik — bu tek gerçek non-200 durum).

#### `GET /api/auth/me`
* **Amaç:** Token sahibinin güncel profilini döner.
* **Yetkili roller:** Tüm authenticated roller.
* **Response (200):** `UserDto`
* **Hata kodları:** `401` (token yok/geçersiz), `404` (kullanıcı bulunamadı/silinmiş).

**UserDto** (`toUserDto`, `src/routes/auth.ts`):
```
id, name, email, role, siteId, status, phone,
unitNo?, block?, tower?, villaNo?, floor?, officeNo?, plates?,
businessName?, businessCategory?, businessDescription?, businessAddress?, businessHours?,
latitude?, longitude?, consentGiven, consentAt?, consentVersion?, createdAt
```

---

### 2.2 Users (`src/routes/users.ts`)

#### `GET /api/users`
* **Amaç:** Siteye ait kullanıcı listesi (sayfalama destekli).
* **Yetkili roller:** admin, resident, security, contractor (merchant engellenir: `blockRoles("merchant")`).
* **Query:** `limit? (max 1000, default 500), offset? (default 0)`
* **Response (200):** `UserDto[]`

#### `GET /api/users/:id`
* **Amaç:** Tekil kullanıcı detayı.
* **Yetkili roller:** Tüm authenticated roller — ancak merchant yalnızca kendi kaydını görebilir; herkes yalnızca kendi `siteId`'sindeki kullanıcıyı görebilir.
* **Response (200):** `UserDto`
* **Hata kodları:** `403` (siteId uyuşmazlığı veya merchant başka bir id istiyor), `404`.

#### `PATCH /api/users/:id`
* **Amaç:** Kullanıcı profili güncelleme.
* **Yetkili roller:** admin → aynı sitedeki herhangi bir kullanıcı; merchant/resident/security → yalnızca kendisi.
* **Request Body:** `{ name?, phone?, unitNo?, block?, tower?, villaNo?, floor?, officeNo?, plates?, businessName?, businessCategory?, businessDescription?, businessAddress?, businessHours?, latitude?, longitude? }`
* **Response (200):** `UserDto`
* **Hata kodları:** `403` (site uyuşmazlığı veya başkasının profilini düzenleme girişimi), `404`.

#### `DELETE /api/users/:id`
* **Amaç:** Kullanıcıyı soft-delete eder (`deletedAt`).
* **Yetkili roller:** yalnızca admin (`blockRoles("resident","security","merchant")`).
* **Response (200):** `{ success: true, user: UserDto }`
* **Hata kodları:** `400` (kendi hesabı, zaten silinmiş, admin rolü), `404`.

#### `POST /api/users/:id/transfer-admin`
* **Amaç:** Adminlik devri; eski adminin `sessionVersion`'ı artırılarak oturumu zorla sonlandırılır.
* **Yetkili roller:** yalnızca admin.
* **Request Body:** `{ reason?: string }`
* **Response (200):** `{ success: true, message: string, newAdmin: UserDto, oldAdmin: UserDto }`
* **Hata kodları:** `400` (kendine devir, hedef zaten admin), `404`.

#### `POST /api/users/:id/kvkk-consent`
* **Amaç:** KVKK rıza kaydı oluşturma (yalnızca kendi hesabı için).
* **Yetkili roller:** Tüm authenticated roller (yalnızca kendi `id`'si).
* **Request Body:** `{ version?: string }` (default `"v1.0"`)
* **Response (200):** `{ success: true, consentGiven: boolean, consentAt: string, consentVersion: string }`
* **Hata kodları:** `403` (başkası adına rıza girişimi).

#### `PATCH /api/users/:id/approve` / `PATCH /api/users/:id/reject`
* **Amaç:** Bekleyen (`pending`) kullanıcı kaydını onaylama/reddetme.
* **Yetkili roller:** yalnızca admin.
* **Response (200):** `UserDto` (status: `active` veya `rejected`)
* **Hata kodları:** `404` (kullanıcı yok veya başka siteye ait).

---

### 2.3 Sites (`src/routes/sites.ts`)

#### `GET /api/sites/lookup` (Public)
* **Amaç:** Join code ile site arama (kayıt akışı için).
* **Rate limit:** 10 istek/dakika (`siteLookupLimiter`).
* **Query:** `joinCode` (zorunlu)
* **Response (200):** `{ id, name, address, settlementType }`
* **Hata kodları:** `400` (parametre eksik), `404` (geçersiz kod).

#### `GET /api/sites` (Public)
* **Amaç:** Silinmemiş tüm sitelerin listesi.
* **Response (200):** `{ id, name, address, adminId, settlementType, createdAt }[]`

#### `GET /api/sites/:id`
* **Amaç:** Tekil site detayı; admin ve resident için ek banka/IBAN bilgisi.
* **Yetkili roller:** Tüm authenticated roller — ancak yalnızca admin veya kendi `siteId`'sine sahip kullanıcılar erişebilir.
* **Response (200):** `{ id, name, address, adminId, settlementType, createdAt, joinCode?(admin), bankName?, accountHolder?, iban?(decrypted) }`
* **Hata kodları:** `403`, `404`.

#### `PATCH /api/sites/:id`
* **Amaç:** Site ayarlarını güncelleme (banka bilgileri dahil, IBAN şifrelenerek saklanır).
* **Yetkili roller:** yalnızca admin, ve yalnızca kendi sitesi.
* **Request Body:** `{ name?, address?, settlementType?, bankName?, accountHolder?, iban? }`
* **Response (200):** `{ id, name, address, adminId, settlementType, joinCode, bankName?, accountHolder?, iban(decrypted), createdAt }`
* **Hata kodları:** `403`, `404`.

---

### 2.4 Payments & User Payments (`src/routes/payments.ts`)

#### `GET /api/payments`
* **Amaç:** Site aidat/gider kalemlerinin listesi.
* **Yetkili roller:** admin, resident, contractor (merchant, security engellenir).
* **Query:** `includeCancelled? (bool), limit? (max 500, default 200), offset?`
* **Response (200):** `PaymentDto[]`

#### `GET /api/payments/:id`
* **Yetkili roller:** admin, resident, contractor.
* **Response (200):** `PaymentDto`
* **Hata kodları:** `404`.

#### `POST /api/payments`
* **Amaç:** Yeni aidat/gider kalemi + hedef kullanıcı/unit için `UserPayment` kayıtlarının atomik oluşturulması.
* **Yetkili roller:** yalnızca admin (`blockNonAdmin`).
* **Ek middleware:** `requireActiveSubscription()` (pasif abonelikte `402`).
* **Rate limit:** 10 istek/dakika (`paymentLimiter`).
* **Request Body:** `{ title, amount, dueDate, type, description?, targetBlocks?, targetUserIds? }`
* **Response (201):** `PaymentDto`
* **Hata kodları:** `400` (zorunlu alan eksik), `402` (abonelik pasif), `409` (aynı dönem+tip için ikinci ödeme kaydı — unit-bazlı tipler için).

#### `DELETE /api/payments/:id`
* **Amaç:** Ödeme kalemini soft-cancel eder; bekleyen `UserPayment`'ları da `cancelled` yapar.
* **Yetkili roller:** yalnızca admin.
* **Response (200):** `{ success: true, payment: PaymentDto, cancelledUserPayments: number }`
* **Hata kodları:** `400` (zaten iptal), `404`.

#### `GET /api/user-payments`
* **Amaç:** Kullanıcı/unit bazlı ödeme kayıtları. Resident yalnızca kendi `userId` veya `unitKey`'ine ait kayıtları görür.
* **Yetkili roller:** admin, resident, merchant, contractor (security engellenir: `blockSecurity`).
* **Query:** `limit? (max 500, default 200), offset?`
* **Response (200):** `UserPaymentDto[]`

#### `GET /api/user-payments/stats`
* **Amaç:** Ödeme istatistikleri (toplam/ödendi/bekliyor/onay bekliyor/reddedildi/iptal + oran).
* **Yetkili roller:** yalnızca admin.
* **Query:** `paymentId?`
* **Response (200):** `{ total, paid, pending, pending_approval, rejected, cancelled, paidRate }`

#### `PATCH /api/user-payments/:id/pay`
* **Amaç:** Resident dekont yükleyerek ödeme bildirir (→ `pending_approval`); admin/security(hariç) doğrudan `paid` işaretler.
* **Yetkili roller:** admin, resident, merchant, contractor (`blockSecurity`).
* **Rate limit:** 10 istek/dakika (`paymentLimiter`, `/api/user-payments` prefix'i altında).
* **Request Body:** `{ note?, receiptUrl?, paymentMethod? }` — resident için `receiptUrl` zorunlu.
* **Response (200):** `UserPaymentDto`
* **Hata kodları:** `400` (zaten ödenmiş/iptal edilmiş, dekont eksik), `403` (site/unit uyuşmazlığı), `404`.

#### `PATCH /api/user-payments/:id/upload-receipt`
* **Amaç:** Dekont yükleme (pay ile ayrı, aynı efekt: → `pending_approval`).
* **Yetkili roller:** admin, resident, merchant, contractor.
* **Request Body:** `{ receiptUrl (zorunlu), note? }`
* **Response (200):** `UserPaymentDto`
* **Hata kodları:** `400`, `403`, `404`.

#### `PATCH /api/user-payments/:id/approve` / `.../reject`
* **Amaç:** Admin dekont onayı/reddi.
* **Yetkili roller:** yalnızca admin (`blockNonAdmin`).
* **Request Body:** `{ note? }`
* **Response (200):** `UserPaymentDto`
* **Hata kodları:** `400` (durum `pending_approval` değilse), `403`, `404`.

#### `PATCH /api/user-payments/:id/manual-pay`
* **Amaç:** Nakit/manuel tahsilat kaydı (admin girer).
* **Yetkili roller:** yalnızca admin.
* **Request Body:** `{ paymentMethod (zorunlu), note? }`
* **Response (200):** `UserPaymentDto`
* **Hata kodları:** `400`, `403`, `404`.

#### `GET /api/payment-audit-logs`
* **Amaç:** Ödeme işlemlerinin audit log kaydı.
* **Yetkili roller:** yalnızca admin.
* **Query:** `paymentId?, userPaymentId?, limit? (max 200, default 50)`
* **Response (200):** Audit log dizisi (id, siteId, paymentId?, userPaymentId?, action, performedBy, performedByName, note?, createdAt).

**PaymentDto:** `id, siteId, title, amount, dueDate, type, description?, targetBlocks[], targetUserIds[], createdBy, cancelledAt?, createdAt, year?, month?, period?`

**UserPaymentDto:** `id, paymentId, userId?, unitKey?, siteId, status, paidAt?, paidByUserId?, paymentMethod?, approvedBy?, approvedAt?, note?, receiptUrl?`

---

### 2.5 Expenses (`src/routes/expenses.ts`)

#### `GET /api/expenses`
* **Yetkili roller:** admin, resident, contractor (merchant, security engellenir).
* **Query:** `includeCancelled?, year?, month?, category?, limit? (max 500, default 200), offset?`
* **Response (200):** `ExpenseDto[]`

#### `POST /api/expenses`
* **Yetkili roller:** admin, contractor (merchant, resident, security engellenir — kod: `blockRoles("merchant","resident","security")`).
* **Ek middleware:** `requireActiveSubscription()`.
* **Request Body:** `{ title, description?, amount, date, category, documentUrl? }`
* **Response (201):** `ExpenseDto`
* **Hata kodları:** `400` (zorunlu alan eksik), `402`.

#### `DELETE /api/expenses/:id`
* **Amaç:** Soft-cancel.
* **Yetkili roller:** admin, contractor (aynı `blockRoles` seti).
* **Response (200):** `ExpenseDto` (cancelledAt dolu)
* **Hata kodları:** `400` (zaten silinmiş), `404`.

**ExpenseDto:** `id, siteId, title, description, amount, date, category, documentUrl?, year?, month?, period?, createdBy, cancelledAt?, createdAt`

---

### 2.6 Notifications (`src/routes/notifications.ts`)

Pipeline: **Route → `NotificationService` → DB + `QueueService` → `PushService`.**

#### `GET /api/notifications`
* **Yetkili roller:** admin, resident, security, contractor (merchant engellenir).
* **Query:** `limit? (max 500, default 100), offset?`
* **Response (200):** `NotificationDto[]` (`readBy: userId[]` alanı dahil)

#### `POST /api/notifications`
* **Yetkili roller:** admin, resident, security, contractor (merchant engellenir).
* **Ek middleware:** `requireActiveSubscription()`.
* **Rate limit:** 20 istek/dakika (`notificationLimiter`).
* **Yetki kısıtlamaları (kod-doğrulanmış):**
  * `resident`: yalnızca `type ∈ {noise, package, general}`. `noise` tipinde aynı hedef kullanıcıya günde 1 bildirim sınırı (`429` aşımda). `package` tipinde yalnızca güvenlik hedeflenebilir.
  * `security`: yalnızca operasyonel tipler (`parking, elevator, security_info, cargo_density`) veya merchant'a olmayan hedefler; merchant'a bildirim gönderemez.
* **Request Body:** `{ type, title, message, toRoles?, toUserIds? }`
* **Response (201):** `NotificationDto`
* **Hata kodları:** `400`, `402`, `403` (rol/tip kısıtlaması), `429` (günlük gürültü limiti).

#### `PATCH /api/notifications/:id/read`
* **Yetkili roller:** admin, resident, security, contractor.
* **Response:** `204 No Content`
* **Hata kodları:** `404`.

**NotificationDto:** `id, type, title, message, fromUserId, fromName, toRoles?, toUserIds?, siteId, readBy[], createdAt`

---

### 2.7 Chats (`src/routes/chats.ts`)

#### `GET /api/chats`
* **Amaç:** Kullanıcının katılımcı olduğu, kendi sitesine ait, kendisi için silinmemiş sohbetler.
* **Yetkili roller:** Tüm authenticated roller.
* **Response (200):** `ChatDto[]`

#### `GET /api/chats/:id/participants`
* **Yetkili roller:** Tüm authenticated roller — yalnızca katılımcılar.
* **Response (200):** `{ id, chatId, userId, joinedAt }[]`
* **Hata kodları:** `403` (katılımcı değil), `404`.

#### `POST /api/chats`
* **Amaç:** Yeni sohbet başlatma; oluşturan otomatik katılımcı olur.
* **Yetkili roller:** admin, resident, security, contractor (merchant engellenir — vendorlar sohbet başlatamaz).
* **Request Body:** `{ title (zorunlu), participantIds: string[] }`
* **Response (201):** `ChatDto`
* **Hata kodları:** `400` (başlık boş).

#### `PATCH /api/chats/:id/close`
* **Yetkili roller:** yalnızca sohbeti oluşturan kişi veya admin.
* **Response (200):** `ChatDto` (status: `closed`)
* **Hata kodları:** `400` (zaten kapalı), `403`, `404`.

#### `DELETE /api/chats/:id`
* **Amaç:** Sohbeti yalnızca istek sahibi için gizler (`deletedFor` dizisine ekler — gerçek silme değildir).
* **Yetkili roller:** Tüm authenticated roller — yalnızca katılımcılar.
* **Response:** `204 No Content`
* **Hata kodları:** `403`, `404`.

**ChatDto:** `id, siteId, title, status, createdBy, closedBy?, closedAt?, createdAt`

---

### 2.8 Messages (`src/routes/messages.ts`)

#### `GET /api/messages`
* **Amaç:** `chatId` verilirse o sohbetin mesajları; verilmezse kullanıcının tüm sohbetlerindeki mesajlar.
* **Yetkili roller:** Tüm authenticated roller — `chatId` varsa katılımcı kontrolü yapılır.
* **Query:** `chatId?, limit? (max 500, default 100), offset?`
* **Response (200):** `MessageDto[]`
* **Hata kodları:** `403` (katılımcı değil).

#### `POST /api/messages`
* **Amaç:** Mesaj gönderme; içerik `maskSensitiveInfo()` ile IBAN/telefon/e-posta bilgileri otomatik maskelenir.
* **Yetkili roller:** Tüm authenticated roller — yalnızca katılımcılar.
* **Rate limit:** 30 istek/dakika (`messageLimiter`).
* **Request Body:** `{ chatId, content }`
* **Response (201):** `MessageDto`
* **Hata kodları:** `400` (sohbet kapalı), `403` (katılımcı değil), `404` (sohbet yok).

**MessageDto:** `id, chatId, fromId, fromName, content, createdAt`

---

### 2.9 Packages (`src/routes/packages.ts`)

#### `GET /api/packages`
* **Yetkili roller:** admin, resident, security, contractor (merchant engellenir).
* **Query:** `limit? (max 500, default 200), offset?`
* **Response (200):** `PackageDto[]`

#### `POST /api/packages`
* **Amaç:** Yeni kargo kaydı.
* **Yetkili roller:** admin, security, contractor (merchant, resident engellenir).
* **Ek middleware:** `requireActiveSubscription()`.
* **Request Body:** `{ recipientUserId, recipientName, senderInfo, description }`
* **Response (201):** `PackageDto`

#### `PATCH /api/packages/:id/status`
* **Yetkili roller:** admin, security, contractor (merchant, resident engellenir).
* **Request Body:** `{ status }`
* **Response (200):** `PackageDto`
* **Hata kodları:** `404`.

**PackageDto:** `id, siteId, recipientUserId, recipientName, senderInfo, description, status, receivedAt, deliveredAt?`

---

### 2.10 Vendors (`src/routes/vendors.ts`)

#### `GET /api/vendor-categories` (Public)
* **Response (200):** `{ id, name, description, createdAt }[]`

#### `GET /api/vendors`
* **Amaç:** merchant → kendi profili; diğerleri → aktif esnaf listesi.
* **Yetkili roller:** Tüm authenticated roller.
* **Query (merchant hariç):** `limit? (max 500, default 200), offset?`
* **Response (200):** `VendorDto[]`

#### `POST /api/vendors`
* **Amaç:** Esnaf profili oluşturma (kullanıcı başına 1 profil).
* **Yetkili roller:** Tüm authenticated roller.
* **Request Body:** `{ name, category, description?, phone?, address?, latitude?, longitude? }`
* **Response (201):** `VendorDto`
* **Hata kodları:** `400` (zaten profili var).

#### `PATCH /api/vendors/:id`
* **Yetkili roller:** yalnızca profil sahibi.
* **Request Body:** `{ name?, category?, description?, phone?, address?, latitude?, longitude?, status? }`
* **Response (200):** `VendorDto`
* **Hata kodları:** `403`, `404`.

#### `GET /api/vendor-requests`
* **Amaç:** merchant → kendisine atanan talepler; diğerleri → siteye ait talepler.
* **Yetkili roller:** Tüm authenticated roller.
* **Query:** `limit? (max 500, default 200), offset?`
* **Response (200):** `VendorRequestDto[]`

#### `POST /api/vendor-requests`
* **Yetkili roller:** Tüm authenticated roller.
* **Ek middleware:** `requireActiveSubscription()`.
* **Rate limit:** 10 istek/dakika (`vendorRequestLimiter`).
* **Request Body:** `{ vendorId?, title, description }`
* **Response (201):** `VendorRequestDto`

#### `PATCH /api/vendor-requests/:id/status`
* **Yetkili roller:** admin, merchant, contractor (resident, security engellenir).
* **Request Body:** `{ status }`
* **Response (200):** `VendorRequestDto`
* **Hata kodları:** `403` (site/atama uyuşmazlığı), `404`.

**VendorDto:** `id, userId, name, category, description, phone, address, latitude?, longitude?, status, createdAt`
**VendorRequestDto:** `id, siteId, requestedBy, vendorId?, title, description, status, assignedAt?, completedAt?, createdAt`

---

### 2.11 Diğer Route'lar (kullanıcı gruplandırmasında ayrı sayılmayan ama mevcut olan)

#### `GET /api/admin-transfers` (`src/routes/admin-transfers.ts`)
* **Yetkili roller:** yalnızca admin.
* **Response (200):** `{ id, siteId, oldAdminId, newAdminId, reason?, transferredAt }[]`

#### `POST /api/upload/presigned-url` (`src/routes/upload.ts`)
* **Amaç:** Cloudflare R2 için presigned upload URL üretimi (dekont/belge yükleme).
* **Yetkili roller:** admin, resident, contractor (merchant, security engellenir).
* **Rate limit:** 10 istek/dakika (`uploadLimiter`).
* **Request Body:** `{ fileName?, contentType, fileSizeBytes? }` — yalnızca `image/jpeg, image/jpg, image/png, application/pdf`, max 10MB.
* **Response (200):** `{ uploadUrl, fileUrl, expiresIn: 300, objectKey }`
* **Hata kodları:** `400` (tip/uzantı/boyut), `503` (`R2_NOT_CONFIGURED` — R2 ortam değişkenleri eksikse).

#### `GET /api/healthz` (Public)
* **Response (200):** `{ status: "ok" }` (Zod şeması `HealthCheckResponse` ile doğrulanır — OpenAPI uyumlu).

---

## 4. Authorization Matrix

Kaynak: her route dosyasındaki `requireAuth`/`blockRoles`/rol içi mantık. `✅` = çağırabilir, `—` = engellenir/mevcut değil.

| Endpoint | Admin | Resident | Security | Merchant | Contractor |
|---|---|---|---|---|---|
| POST /auth/login, /auth/register | ✅ | ✅ | ✅ | ✅ | ✅ |
| GET /auth/me | ✅ | ✅ | ✅ | ✅ | ✅ |
| GET /users | ✅ | ✅ | ✅ | — | ✅ |
| GET /users/:id | ✅(kendi site) | ✅(kendi site) | ✅(kendi site) | ✅(yalnız kendisi) | ✅(kendi site) |
| PATCH /users/:id | ✅(herkes) | ✅(kendisi) | ✅(kendisi) | ✅(kendisi) | ✅(kendisi)* |
| DELETE /users/:id | ✅ | — | — | — | —* |
| POST /users/:id/transfer-admin | ✅ | — | — | — | —* |
| POST /users/:id/kvkk-consent | ✅(kendisi) | ✅(kendisi) | ✅(kendisi) | ✅(kendisi) | ✅(kendisi) |
| PATCH /users/:id/approve, /reject | ✅ | — | — | — | —* |
| GET /sites, /sites/lookup | ✅ | ✅ | ✅ | ✅ | ✅ |
| GET /sites/:id | ✅ | ✅(kendi site) | — | — | — |
| PATCH /sites/:id | ✅(kendi site) | — | — | — | — |
| GET/POST /payments, DELETE /payments/:id | ✅ | ✅(GET) | — | — | ✅(GET) |
| GET /user-payments | ✅ | ✅(kendi kayıt) | — | ✅ | ✅ |
| PATCH /user-payments/:id/pay, /upload-receipt | ✅ | ✅(kendi kayıt) | — | ✅ | ✅ |
| PATCH /user-payments/:id/approve, /reject, /manual-pay | ✅ | — | — | — | — |
| GET /payment-audit-logs | ✅ | — | — | — | — |
| GET /expenses | ✅ | ✅ | — | — | ✅ |
| POST/DELETE /expenses | ✅ | — | — | — | ✅ |
| GET/POST /notifications | ✅ | ✅(kısıtlı tip) | ✅(kısıtlı tip) | — | ✅ |
| GET/POST /chats | ✅ | ✅ | ✅ | — | ✅ |
| GET /messages, POST /messages | ✅ | ✅ | ✅ | ✅(katılımcıysa) | ✅ |
| GET/POST /packages, PATCH status | ✅ | ✅(GET) | ✅ | — | ✅(POST/PATCH) |
| GET /vendor-categories, GET /vendors | ✅ | ✅ | ✅ | ✅(kendi profili) | ✅ |
| POST /vendors, PATCH /vendors/:id | ✅ | ✅ | ✅ | ✅(kendi profili) | ✅ |
| GET/POST /vendor-requests | ✅ | ✅ | ✅ | ✅(atanan) | ✅ |
| PATCH /vendor-requests/:id/status | ✅ | — | — | ✅(atanan) | ✅ |
| GET /admin-transfers | ✅ | — | — | — | — |
| POST /upload/presigned-url | ✅ | ✅ | — | — | ✅ |
| GET /healthz | ✅ | ✅ | ✅ | ✅ | ✅ |

\* `contractor` rolü kodda tanımlıdır (`AuthUser.role` tipinde serbest `string`) ve genel middleware'lerde (`blockRoles` listelerinde adı geçmediği için) engellenmez; ancak contractor'a özgü iş mantığı (örn. "yalnızca kendi projesi") **hiçbir route'ta implement edilmemiştir** — bu, contractor rolünün Construction/Delivery modülleriyle birlikte Planned olduğunu doğrular (bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md). Contractor bugün, kısıtlanmamış diğer endpoint'lere resident'a benzer şekilde erişebilir durumdadır.

---

## 5. Socket.IO

**Durum: Gerçek zamanlı Socket.IO sunucusu çalışmıyor.**

Kod incelemesi (`src/index.ts`, `src/app.ts`) doğrular ki:
* Sunucu `app.listen()` ile başlatılır — `http.createServer()` + `socket.io` `Server()` örneği **hiçbir yerde oluşturulmamıştır**.
* `src/services/ChatService.ts` içinde `WebSocketChatProvider` adlı bir sınıf **mevcuttur** ancak yalnızca bir **iskelet (scaffold)**'tir; hiçbir route veya servis bu sağlayıcıyı `chatService.useProvider(...)` ile aktive etmemektedir. Varsayılan ve tek aktif sağlayıcı `PollingChatProvider`'dır.
* Bu nedenle mevcut sohbet/bildirim güncellemeleri istemci tarafında **HTTP polling** ile yapılır; sunucu tarafında yayınlanan (`emit`) hiçbir gerçek olay yoktur.
* Tanımlı ama **kullanılmayan** olay: `new_message` (yalnızca `WebSocketChatProvider` aktive edilirse `chat:${chatId}` odasına emit edilecek şekilde kodlanmıştır — bugün tetiklenmez).

**Sonuç:** Bugün itibarıyla çalışan hiçbir Socket.IO event yoktur. Gerçek zamanlı iletişim, ROADMAP.md Sprint 8 kapsamında Planned'dır.

---

## 6. Planned API (Henüz Implement Edilmemiş)

Aşağıdaki endpoint'ler/gruplar kodda **bulunmamaktadır** ve yalnızca planlama amaçlı listelenmiştir (bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md, ROADMAP.md):

| Grup | Durum | Hedef Sprint |
|---|---|---|
| Dashboard endpoint grubu (özet istatistik/analitik route'ları) | Planned | Belirlenmedi |
| Construction (İnşaat) — `ConstructionUpdate`, `ConstructionMilestone` route'ları | Planned | Sprint 2–3 |
| Delivery (Teslim) — `DeliveryFile` route'ları | Planned | Sprint 4–5 |
| Noise (Gürültü Bildirimi) — `NoiseComplaint` özel route'ları (mevcut `/notifications` type=noise akışından bağımsız, kalıcı model) | Planned | Sprint 1 |
| Gerçek zamanlı Socket.IO sunucusu ve canlı event'ler | Planned | Sprint 8 |
| Ortak Pazar (Marketplace) route'ları | Planned | Sprint 6 |
| Push tercihleri / kalıcı kuyruk (Redis/BullMQ) endpoint'leri | Planned | Sprint 7 |

**Kural:** Bu tablodaki hiçbir madde "implement edildi" olarak işaretlenmez; bir madde gerçek route/migration ile doğrulandığında bu bölümden çıkarılıp ilgili bölüme (2/3/4/5) taşınır ve kanıt eklenir.

---

## 7. Bu Doküman Canlıdır

Bu doküman canlıdır. **Her yeni endpoint eklendiğinde güncellenecektir.** Güncelleme kuralları:

1. Yeni bir route eklendiğinde, ilgili endpoint grubu bölümüne (Bölüm 2/3) HTTP method, URL, amaç, yetkili roller, request body, response ve hata kodlarıyla birlikte eklenir.
2. Authorization Matrix (Bölüm 4) güncellenir.
3. Eğer OpenAPI şeması (`@workspace/api-zod` veya eşdeğeri) mevcutsa, endpoint'in şema ile uyumlu olduğu doğrulanır.
4. Planned bir madde gerçek koda dönüştüğünde Bölüm 6'dan çıkarılır.
5. Versiyon numarası ve "Son güncelleme" tarihi güncellenir.
