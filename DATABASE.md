# DATABASE.md — Veritabanı Referansı

> Bu doküman, Site Yönetim Sistemi'nin resmi veritabanı referansıdır.
> **Kural:** Bu dosya `artifacts/api-server/prisma/schema.prisma` ile birebir uyumludur. Varsayım içermez; yalnızca şemada gerçekten var olan alan, ilişki ve index'ler belgelenir.
> **Canlı bir dokümandır** — her migration sonrası güncellenir.

Son güncelleme: 09 Temmuz 2026
Kaynak: `artifacts/api-server/prisma/schema.prisma`
Versiyon: 1.0

---

## 1. Database Overview

* **Veritabanı motoru:** PostgreSQL
* **ORM:** Prisma (`prisma-client-js`)
* **Multi-Tenant yaklaşımı:** Shared schema, row-level tenancy. Tek bir veritabanı şeması tüm site'lar (tenant'lar) tarafından paylaşılır; izolasyon her tenant-özel tabloda bulunan `siteId` (`site_id`) alanı ve uygulama katmanında zorunlu `WHERE siteId = ...` filtresi ile sağlanır (bkz. Bölüm 5).
* **Soft Delete stratejisi:** Bazı tablolarda (`sites`, `users`) `deletedAt` (`deleted_at`, nullable `DateTime`) alanı bulunur. Silme işlemi fiziksel `DELETE` yerine bu alanın doldurulmasıyla yapılır. Şemada soft delete alanı bulunmayan tablolar (ör. `payments`, `expenses`) kendi iptal alanlarını kullanır (`cancelledAt`) — bkz. ilgili tablo bölümleri.
* **Audit Log ilişkisi:** `payment_audit_logs` tablosu finansal işlemleri (ödeme/gider oluşturma, onaylama, iptal etme) `siteId`, `paymentId`, `userPaymentId` alanları üzerinden gevşek bağlı (loose-coupled, FK constraint'i yok) biçimde izler. Foreign key constraint'i olmaması, audit kaydının orijinal kayıt silinse/değişse bile korunmasını sağlar.

---

## 2. Entity Relationship Overview

Şemadaki ana varlıklar ve aralarındaki akış aşağıdaki gibidir (metinsel ERD):

```
Plan
 └─< Subscription (siteId ile Site'a bağlı, ancak Site tablosunda FK yok — bkz. Bölüm 5)

Site  (tenant kökü)
 └─< User  (site_id)
      ├─< UserPayment  ("UserPaymentOwner" — kullanıcı ödeme sahibi)
      ├─< UserPayment  ("UserPaymentPaidBy" — ödemeyi yapan kişi farklı olabilir)
      ├─< Package      ("PackageRecipient")
      ├─< VendorRequest ("VendorRequestor")
      ├─< Vendor        ("VendorProfile")
      ├─< ChatParticipant ("ChatParticipantUser")
      └─< NotificationRead ("NotificationReadUser")

Payment  (site_id)
 └─< UserPayment  (payment_id)
      └─< PaymentAuditLog  (gevşek bağlı: payment_id, user_payment_id)

Expense  (site_id)  — bağımsız, Payment'tan ayrı finans kaydı

Chat  (site_id)
 ├─< Message          (chat_id)
 └─< ChatParticipant  (chat_id, user_id) — many-to-many köprü tablosu

Notification  (site_id)
 └─< NotificationRead  (notification_id, user_id) — many-to-many köprü tablosu

Vendor  (user_id → User)
 └─< VendorRequest  (vendor_id, nullable)

VendorCategory  — bağımsız referans tablosu (Vendor.category alanla string olarak tutulur, FK yok)

AdminTransfer  (site_id) — bağımsız denetim kaydı, User'a FK yok (old_admin_id/new_admin_id string)
```

**Önemli not:** `Site` modelinde şu an herhangi bir Prisma `@relation` tanımlı değildir. Diğer tüm tablolar `siteId` alanını taşır ancak bu alan `Site.id`'ye **veritabanı seviyesinde FK constraint'i ile bağlı değildir** (uygulama seviyesinde tutarlılık sağlanır). Bu, mevcut şemanın doğrulanmış bir gerçeğidir, varsayım değildir.

---

## 3. Tablo Referansları

### 3.1 `plans` (model: `Plan`)

* **Amaç:** SaaS abonelik planlarını tanımlar (fiyat, kullanıcı/site limiti, özellikler).
* **Kullanıldığı modüller:** Abonelik yönetimi, `requireActiveSubscription()` middleware'i (dolaylı, `Subscription` üzerinden).
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (diğer tabloların referans verdiği taraf)
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `name` | String | Hayır | Benzersiz plan adı (`@unique`) |
  | `maxUsers` | Int | Hayır | Plan başına maksimum kullanıcı |
  | `maxSites` | Int | Hayır | Plan başına maksimum site |
  | `features` | String[] | Hayır (boş dizi olabilir) | Özellik listesi |
  | `monthlyPrice` | Decimal(12,2) | Hayır | Aylık fiyat |
  | `yearlyPrice` | Decimal(12,2) | Hayır | Yıllık fiyat |
  | `isActive` | Boolean | Hayır | Varsayılan `true` |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** Yok (yalnızca `name` üzerinde `@unique`)
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok (doğrudan)

---

### 3.2 `subscriptions` (model: `Subscription`)

* **Amaç:** Bir site'ın hangi plana, hangi durumda (trialing/active/past_due/suspended/cancelled) abone olduğunu tutar.
* **Kullanıldığı modüller:** `requireActiveSubscription()` middleware'i — 5 kritik POST endpoint'i (payments, expenses, notifications, packages, vendor-requests).
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `planId` → `Plan.id`
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | Tenant referansı (FK constraint yok) |
  | `planId` | String | Hayır | FK → `plans.id` |
  | `status` | String | Hayır | Varsayılan `"active"` |
  | `trialEndsAt` | DateTime? | **Evet** | Deneme süresi bitişi |
  | `currentPeriodStart` | DateTime | Hayır | Mevcut dönem başlangıcı |
  | `currentPeriodEnd` | DateTime | Hayır | Mevcut dönem bitişi |
  | `cancelledAt` | DateTime? | **Evet** | İptal tarihi |
  | `suspendedAt` | DateTime? | **Evet** | Askıya alma tarihi |
  | `externalProviderId` | String? | **Evet** | Harici ödeme sağlayıcı referansı |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
  | `updatedAt` | DateTime | Hayır | `@updatedAt` |
* **Index'ler:** `[siteId, status]`, `[siteId, currentPeriodEnd]`
* **Soft Delete:** Yok (durum `status` alanı ile yönetilir: cancelled/suspended)
* **Audit Log ilişkisi:** Yok (doğrudan)

---

### 3.3 `sites` (model: `Site`)

* **Amaç:** Tenant kök varlığı; her site (apartman/proje) bir kayıttır.
* **Kullanıldığı modüller:** Tüm modüller (tenant kökü).
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `name` | String | Hayır | Site adı |
  | `address` | String | Hayır | Varsayılan `""` |
  | `adminId` | String | Hayır | Varsayılan `""` — yönetici kullanıcı referansı (FK yok) |
  | `joinCode` | String? | **Evet** | Katılım kodu |
  | `settlementType` | String | Hayır | Varsayılan `"site"` |
  | `bankName` | String? | **Evet** | Banka adı |
  | `accountHolder` | String? | **Evet** | Hesap sahibi |
  | `iban` | String? | **Evet** | IBAN (şifrelenmiş saklanır, bkz. ARCHITECTURE.md §8/§20) |
  | `deletedAt` | DateTime? | **Evet** | Soft delete alanı |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** Yok
* **Soft Delete:** **Var** (`deletedAt`)
* **Audit Log ilişkisi:** Yok (doğrudan model ilişkisi yok; site fazı/yönetici değişiklikleri `admin_transfers` üzerinden izlenir)

---

### 3.4 `users` (model: `User`)

* **Amaç:** Site'a bağlı tüm kullanıcılar (admin, resident, security, merchant, contractor rolleri dahil — not: `role` alanı serbest string, enum değildir).
* **Kullanıldığı modüller:** Auth, tüm rol bazlı modüller.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (bu tablo diğerlerinin referans verdiği taraf); `siteId` → `Site.id` FK constraint'i olmadan tutulur.
* **Alanlar (önemli olanlar):**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `name` | String | Hayır | |
  | `email` | String | Hayır | `@unique` |
  | `passwordHash` | String | Hayır | |
  | `role` | String | Hayır | admin/resident/security/merchant/contractor (uygulama seviyesinde kısıtlanır) |
  | `siteId` | String | Hayır | Tenant referansı |
  | `status` | String | Hayır | Varsayılan `"active"` |
  | `phone` | String | Hayır | Varsayılan `""` |
  | `unitNo`, `block`, `tower`, `villaNo`, `floor`, `officeNo` | String? | **Evet** | Konut/işyeri konum bilgisi |
  | `plates` | String[] | Hayır (boş olabilir) | Araç plakaları |
  | `businessName`, `businessCategory`, `businessDescription`, `businessAddress`, `businessHours` | String? | **Evet** | Esnaf (merchant) profil alanları |
  | `latitude`, `longitude` | Float? | **Evet** | Konum |
  | `consentGiven` | Boolean | Hayır | Varsayılan `false` — KVKK onayı |
  | `consentAt` | DateTime? | **Evet** | Onay tarihi |
  | `consentVersion` | String? | **Evet** | Onay verilen metin versiyonu |
  | `sessionVersion` | Int | Hayır | Varsayılan `0` — JWT geçersiz kılma mekanizması |
  | `pushToken`, `pushPlatform` | String? | **Evet** | Push notification kaydı |
  | `lastPushAt` | DateTime? | **Evet** | |
  | `deletedAt` | DateTime? | **Evet** | Soft delete alanı |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Back-relations:** `userPaymentsOwned`, `userPaymentsPaid`, `packages`, `vendorRequests`, `vendors`, `chatParticipations`, `notificationReads`
* **Index'ler:** `[siteId]`, `[siteId, deletedAt]`, `[siteId, status]`
* **Soft Delete:** **Var** (`deletedAt`)
* **Audit Log ilişkisi:** Yok (doğrudan); kullanıcıya ait finansal işlemler `payment_audit_logs`'da `performedBy` alanı üzerinden görünür.

---

### 3.5 `admin_transfers` (model: `AdminTransfer`)

* **Amaç:** Bir site'ın yönetici değişikliklerini (devir) kayıt altına alır.
* **Kullanıldığı modüller:** Yönetim devri akışı, denetim.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (`oldAdminId`, `newAdminId` string olarak tutulur, FK constraint'i yok)
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `oldAdminId` | String | Hayır | |
  | `newAdminId` | String | Hayır | |
  | `reason` | String? | **Evet** | |
  | `transferredAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** `[siteId, transferredAt DESC]`
* **Soft Delete:** Yok (denetim kaydı, silinmez)
* **Audit Log ilişkisi:** Bu tablo kendisi bir tür audit log niteliğindedir.

---

### 3.6 `notifications` (model: `Notification`)

* **Amaç:** Site içi duyuru/bildirimleri tutar.
* **Kullanıldığı modüller:** Duyuru sistemi, `NotificationService`.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (`fromUserId` string, FK constraint'i yok); `NotificationRead.notificationId` bu tabloya FK ile bağlanır.
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `type` | String | Hayır | |
  | `title` | String | Hayır | |
  | `message` | String | Hayır | |
  | `fromUserId` | String | Hayır | |
  | `fromName` | String | Hayır | |
  | `toRoles` | String[] | Hayır (boş olabilir) | Hedef roller |
  | `toUserIds` | String[] | Hayır (boş olabilir) | Hedef kullanıcılar |
  | `siteId` | String | Hayır | |
  | `readBy` | String[] | Hayır (boş olabilir) | (Not: `notification_reads` tablosu ile birlikte var — iki farklı okunma takip mekanizması şemada mevcut) |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** `[siteId, createdAt DESC]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok (doğrudan)

---

### 3.7 `notification_reads` (model: `NotificationRead`)

* **Amaç:** Hangi kullanıcının hangi bildirimi okuduğunu tutan many-to-many köprü tablosu.
* **Kullanıldığı modüller:** Duyuru/bildirim okunma takibi.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `notificationId` → `Notification.id`, `userId` → `User.id`
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `notificationId` | String | Hayır | FK |
  | `userId` | String | Hayır | FK |
  | `readAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** `@@unique([notificationId, userId])`, `[notificationId]`, `[userId]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok

---

### 3.8 `payments` (model: `Payment`)

* **Amaç:** Aidat/ödeme talebi ana kaydı (ör. "2026 Ocak Aidatı").
* **Kullanıldığı modüller:** Finans modülü.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (bu tablo `UserPayment` tarafından referans alınır)
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `title` | String | Hayır | |
  | `amount` | Decimal(12,2) | Hayır | |
  | `dueDate` | String | Hayır | |
  | `type` | String | Hayır | |
  | `description` | String? | **Evet** | |
  | `targetBlocks` | String[] | Hayır | Varsayılan `[]` |
  | `targetUserIds` | String[] | Hayır | Varsayılan `[]` |
  | `year`, `month` | Int? | **Evet** | |
  | `period` | String? | **Evet** | |
  | `createdBy` | String | Hayır | Varsayılan `""` |
  | `cancelledAt` | DateTime? | **Evet** | İptal alanı (soft-delete benzeri, kendi adlandırmasıyla) |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Back-relations:** `userPayments`
* **Index'ler:** `[siteId, createdAt DESC]`, `[siteId, cancelledAt]`, `[siteId, year, month]`, `[siteId, type]`
* **Soft Delete:** Klasik `deletedAt` yok; iptal `cancelledAt` alanı ile temsil edilir.
* **Audit Log ilişkisi:** **Var** — `payment_audit_logs.paymentId` üzerinden.

---

### 3.9 `user_payments` (model: `UserPayment`)

* **Amaç:** Bir `Payment`in kullanıcı veya birim (unit) bazında ödeme durumunu tutar.
* **Kullanıldığı modüller:** Finans modülü (unit-based ve user-based aidat takibi).
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `paymentId` → `Payment.id`, `userId` → `User.id` (nullable, `"UserPaymentOwner"`), `paidByUserId` → `User.id` (nullable, `"UserPaymentPaidBy"`)
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `paymentId` | String | Hayır | FK |
  | `userId` | String? | **Evet** | Kullanıcı bazlı takipte dolu; unit-based'de boş olabilir |
  | `unitKey` | String? | **Evet** | Unit-based takip anahtarı |
  | `siteId` | String | Hayır | |
  | `status` | String | Hayır | Varsayılan `"pending"` |
  | `paidAt` | DateTime? | **Evet** | |
  | `paidByUserId` | String? | **Evet** | Ödemeyi fiilen yapan kişi (sahibinden farklı olabilir) |
  | `paymentMethod` | String? | **Evet** | |
  | `approvedBy` | String? | **Evet** | |
  | `approvedAt` | DateTime? | **Evet** | |
  | `note` | String? | **Evet** | |
  | `receiptUrl` | String? | **Evet** | R2'de saklanan dekont URL'i |
* **Index'ler:** `[paymentId]`, `[paymentId, status]`, `[userId]`, `[unitKey, siteId]`, `[siteId, status]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** **Var** — `payment_audit_logs.userPaymentId` üzerinden.

---

### 3.10 `payment_audit_logs` (model: `PaymentAuditLog`)

* **Amaç:** Finansal işlemlerin (oluşturma, onaylama, iptal) denetim kaydı.
* **Kullanıldığı modüller:** Finans modülü, güvenlik/KVKK denetimi.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok — `paymentId` ve `userPaymentId` **kasıtlı olarak FK constraint'siz** tutulur (orijinal kayıt silinse/değişse bile audit kaydının korunması için).
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `paymentId` | String? | **Evet** | |
  | `userPaymentId` | String? | **Evet** | |
  | `action` | String | Hayır | |
  | `performedBy` | String | Hayır | |
  | `performedByName` | String | Hayır | |
  | `note` | String? | **Evet** | |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** `[siteId, createdAt DESC]`, `[paymentId]`, `[userPaymentId]`
* **Soft Delete:** Yok (denetim kaydı, silinmez)
* **Audit Log ilişkisi:** Bu tablo bizzat audit log'dur.

---

### 3.11 `expenses` (model: `Expense`)

* **Amaç:** Site giderlerini tutar (aidat gelirinden bağımsız gider kaydı).
* **Kullanıldığı modüller:** Finans modülü.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `title` | String | Hayır | |
  | `description` | String | Hayır | Varsayılan `""` |
  | `amount` | Decimal(12,2) | Hayır | |
  | `date` | String | Hayır | |
  | `category` | String | Hayır | |
  | `documentUrl` | String? | **Evet** | R2 belge URL'i |
  | `year`, `month` | Int? | **Evet** | |
  | `period` | String? | **Evet** | |
  | `createdBy` | String | Hayır | |
  | `cancelledAt` | DateTime? | **Evet** | |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** `[siteId, createdAt DESC]`, `[siteId, year, month]`, `[siteId, cancelledAt]`
* **Soft Delete:** `cancelledAt` ile temsil edilir; klasik `deletedAt` yok.
* **Audit Log ilişkisi:** Şemada doğrudan bir FK yok; `payment_audit_logs` yalnızca `paymentId`/`userPaymentId` alanlarını taşır, `expenseId` alanı **mevcut değildir**.

---

### 3.12 `chats` (model: `Chat`)

* **Amaç:** Sohbet oturumlarını tutar.
* **Kullanıldığı modüller:** Sohbet sistemi.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (bu tablo `Message` ve `ChatParticipant` tarafından referans alınır)
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `title` | String | Hayır | |
  | `status` | String | Hayır | Varsayılan `"open"` |
  | `createdBy` | String | Hayır | |
  | `closedBy` | String? | **Evet** | |
  | `closedAt` | DateTime? | **Evet** | |
  | `deletedFor` | String[] | Hayır | Varsayılan boş — kullanıcı bazlı "benden sil" listesi |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Back-relations:** `messages`, `participants`
* **Index'ler:** `[siteId, createdAt DESC]`
* **Soft Delete:** Klasik `deletedAt` yok; `status` (`open`/kapalı) ve `deletedFor` (kullanıcı bazlı gizleme) ile yönetilir.
* **Audit Log ilişkisi:** Yok

---

### 3.13 `chat_participants` (model: `ChatParticipant`)

* **Amaç:** Bir sohbete kimlerin katıldığını tutan many-to-many köprü tablosu.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `chatId` → `Chat.id`, `userId` → `User.id`
* **Alanlar:** `id`, `chatId`, `userId`, `joinedAt` (varsayılan `now()`)
* **Index'ler:** `@@unique([chatId, userId])`, `[userId]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok

---

### 3.14 `messages` (model: `Message`)

* **Amaç:** Sohbet içi mesajlar.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `chatId` → `Chat.id`
* **Alanlar:** `id`, `chatId`, `fromId` (FK yok, string), `fromName`, `content`, `createdAt` (varsayılan `now()`)
* **Index'ler:** `[chatId, createdAt ASC]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok

---

### 3.15 `packages` (model: `Package`)

* **Amaç:** Kargo takibi.
* **Kullanıldığı modüller:** Kargo/güvenlik modülü.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `recipientUserId` → `User.id`
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `recipientUserId` | String | Hayır | FK |
  | `recipientName` | String | Hayır | |
  | `senderInfo` | String | Hayır | |
  | `description` | String | Hayır | |
  | `status` | String | Hayır | Varsayılan `"received"` |
  | `receivedAt` | DateTime | Hayır | Varsayılan `now()` |
  | `deliveredAt` | DateTime? | **Evet** | |
* **Index'ler:** `[siteId, receivedAt DESC]`, `[siteId, status]`, `[recipientUserId]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok

---

### 3.16 `vendor_categories` (model: `VendorCategory`)

* **Amaç:** Esnaf kategori referans listesi.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** Yok (bağımsız referans tablosu; `Vendor.category` alanı buraya string olarak serbest referans verir, FK constraint'i yoktur)
* **Alanlar:** `id`, `name` (`@unique`), `description` (varsayılan `""`), `createdAt`
* **Index'ler:** Yok (yalnızca `name` `@unique`)
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok

---

### 3.17 `vendors` (model: `Vendor`)

* **Amaç:** Esnaf (merchant) profili.
* **Kullanıldığı modüller:** Esnaf modülü.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `userId` → `User.id`
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `userId` | String | Hayır | FK |
  | `name` | String | Hayır | |
  | `category` | String | Hayır | |
  | `description` | String | Hayır | Varsayılan `""` |
  | `phone` | String | Hayır | Varsayılan `""` |
  | `address` | String | Hayır | Varsayılan `""` |
  | `latitude`, `longitude` | Float? | **Evet** | |
  | `status` | String | Hayır | Varsayılan `"active"` |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Back-relations:** `requests`
* **Index'ler:** `[userId]`, `[status]`
* **Soft Delete:** Yok (`status` alanı ile pasifleştirme yapılabilir)
* **Audit Log ilişkisi:** Yok

---

### 3.18 `vendor_requests` (model: `VendorRequest`)

* **Amaç:** Sakinlerin esnaftan talep oluşturması.
* **Kullanıldığı modüller:** Esnaf modülü.
* **Primary Key:** `id` (UUID)
* **Foreign Key:** `requestedBy` → `User.id`, `vendorId` → `Vendor.id` (nullable)
* **Alanlar:**
  | Alan | Tip | Nullable | Açıklama |
  |---|---|---|---|
  | `id` | String (UUID) | Hayır | PK |
  | `siteId` | String | Hayır | |
  | `requestedBy` | String | Hayır | FK |
  | `vendorId` | String? | **Evet** | FK (atanmamışsa boş) |
  | `title` | String | Hayır | |
  | `description` | String | Hayır | |
  | `status` | String | Hayır | Varsayılan `"pending"` |
  | `assignedAt` | DateTime? | **Evet** | |
  | `completedAt` | DateTime? | **Evet** | |
  | `createdAt` | DateTime | Hayır | Varsayılan `now()` |
* **Index'ler:** `[siteId, createdAt DESC]`, `[siteId, status]`, `[vendorId]`
* **Soft Delete:** Yok
* **Audit Log ilişkisi:** Yok

---

## 4. İlişkiler

### One-to-One
Şemada tanımlı bir one-to-one ilişki **bulunmamaktadır.**

### One-to-Many
* `Plan` → `Subscription` (bir plana birden çok abonelik bağlanabilir)
* `User` → `UserPayment` ("UserPaymentOwner" ve "UserPaymentPaidBy" olmak üzere iki ayrı ilişki)
* `User` → `Package` ("PackageRecipient")
* `User` → `VendorRequest` ("VendorRequestor")
* `User` → `Vendor` ("VendorProfile")
* `Payment` → `UserPayment`
* `Notification` → `NotificationRead`
* `Chat` → `Message`
* `Vendor` → `VendorRequest`

### Many-to-Many
* `User` ↔ `Chat` — köprü tablosu: `ChatParticipant` (`@@unique([chatId, userId])`)
* `User` ↔ `Notification` — köprü tablosu: `NotificationRead` (`@@unique([notificationId, userId])`)

---

## 5. Multi-Tenant Kuralları

### Site bazlı (tenant-özel) tablolar
`siteId` alanı taşıyan ve bir site'a özel veri içeren tablolar:

`users`, `notifications`, `notification_reads` (dolaylı, `Notification.siteId` üzerinden), `payments`, `user_payments`, `payment_audit_logs`, `expenses`, `chats`, `packages`, `vendor_requests`, `subscriptions`, `admin_transfers`

### Global (tenant'lar arası paylaşılan) tablolar
`siteId` alanı taşımayan, tüm site'lar tarafından paylaşılan referans/tanım tabloları:

`plans`, `vendor_categories`

`sites` tablosunun kendisi de tenant kökü olduğu için "global" değil, tenant tanımının kendisidir.

**Kısmen global / dolaylı bağlı tablolar:**
* `vendors` — doğrudan `siteId` taşımaz; `userId` üzerinden `User.siteId`'ye dolaylı bağlıdır. Bir esnaf sorgulanırken izolasyon `User` join'i üzerinden sağlanmalıdır.
* `chat_participants`, `messages` — doğrudan `siteId` taşımaz; `chatId` üzerinden `Chat.siteId`'ye dolaylı bağlıdır.

### Tenant izolasyonu nasıl sağlanır?
* Veritabanı şeması seviyesinde ayrım **yoktur** (shared schema, row-level tenancy).
* İzolasyon, uygulama (API) katmanında sağlanır: JWT'den çıkarılan `req.authUser.siteId`, doğrudan `siteId` taşıyan tablolarda `WHERE siteId = ...` olarak; dolaylı bağlı tablolarda (`vendors`, `messages`, `chat_participants`) ilgili üst kaydın (`User`, `Chat`) `siteId`'si join/önce-sorgu ile doğrulanarak enjekte edilir.
* Veritabanı seviyesinde foreign key ile `Site` tablosuna bağlanan **hiçbir tablo yoktur** — bu, izolasyonun tamamen uygulama disiplinine dayandığı anlamına gelir ve yeni geliştirilen her route'ta mutlaka gözden geçirilmesi gereken bir risktir (bkz. ARCHITECTURE.md §12).

---

## 6. Rol Bazlı Veri Erişimi

Aşağıdaki tablo, şemadan ve mevcut route yapısından doğrulanabilen erişim düzeyini özetler. Ayrıntılı iş kuralları `BUSINESS_RULES.md`'de belgelenecektir.

| Rol | Okuma | Yazma |
|---|---|---|
| **admin** | Kendi `siteId`'sine ait tüm tablolar (`users`, `payments`, `user_payments`, `expenses`, `notifications`, `packages`, `vendors`, `vendor_requests`, `chats`, `subscriptions`) | Kendi site'ı için tüm yazma işlemleri (aidat/gider oluşturma, duyuru, kullanıcı yönetimi) |
| **resident** | Kendine ait `user_payments`, yayınlanmış `notifications`, kendi `packages`, katıldığı `chats`/`messages`, `vendors`/`vendor_categories` (site geneli) | Kendi `vendor_requests` oluşturma, kendi ödemesini işaretleme/dekont yükleme, `chats`/`messages` oluşturma |
| **security** | `packages` (site geneli) | `packages` oluşturma/güncelleme (teslimat durumu) |
| **merchant** | Kendi `vendors` profili, kendine atanan `vendor_requests` | Kendi `vendors` profilini güncelleme, atanan `vendor_requests` durumunu güncelleme |
| **contractor** | Yalnızca kendi projesine ait veriler (bkz. Bölüm 7 ve 8 — bu tablolar şemada henüz mevcut değil) | Aynı kapsamda |

**Not:** Şema bu yetkilendirmeyi zorunlu kılmaz (tablo seviyesinde rol kısıtlaması yoktur); tüm kontroller `src/middlewares/requireRole.ts` ve route içi kontrollerle uygulama katmanında yapılır.

---

## 7. Construction Modülü

**Doğrulama sonucu:** `ConstructionUpdate`, `ConstructionMilestone` ve `DeliveryFile` modelleri, mevcut `artifacts/api-server/prisma/schema.prisma` dosyasında **bulunmamaktadır**. Kod tabanında (`src/`) bu modellere ait route veya servis dosyası da tespit edilmemiştir.

Bu modüller `REPLIT_CONTEXT.md`'de Sprint 1 kapsamında "tamamlandı" olarak listelenmiş olsa da, güncel veritabanı şeması bu doğrulamayı desteklememektedir. Bu doküman kural gereği ("koddan doğrulanmayan hiçbir alan yazma") bu modülleri **mevcut** olarak belgeleyemez.

**Aksiyon önerisi:** Bu tutarsızlık `PROJECT_GUIDE.md` / `REPLIT_CONTEXT.md` ile gerçek kod tabanı arasında bir sprint geçmişi kaydı uyuşmazlığıdır ve netleştirilmesi gerekir. Construction/Delivery modelleri Bölüm 8'de "Planned" olarak işaretlenmiştir; gerçek şema durumu netleşene kadar bu modülün DB tasarımı hakkında ek varsayım yapılmamıştır.

---

## 8. Gelecek Genişlemeler (Planned)

Aşağıdaki tablolar mevcut şemada **yer almamaktadır**. Bu bölüm, planlanan/beklenen mimariyi kayıt altına almak amacıyla tutulur; hiçbiri şu an sorgulanabilir veya migrate edilmiş değildir.

| Planlanan Tablo | Amaç (öngörülen) | Durum |
|---|---|---|
| `Unit` | Bağımsız bölüm (daire/villa/ofis) kaydını `User`'dan ayrıştırıp bağımsız bir varlık haline getirmek; şu an birim bilgisi `User.unitNo/block/tower/villaNo/floor/officeNo` alanlarında dağınık tutuluyor | Planned |
| `Warranty` | Teslim sonrası garanti takibi (Delivery Experience genişlemesi) | Planned |
| `MeterReading` | Sayaç okuma kayıtları (su/elektrik/doğalgaz) | Planned |
| `DeliveryDocument` | Dijital teslim sürecine ait belge/sözleşme kayıtları | Planned |
| `ContractorSite` | Bir müteahhidin hangi site(ler)e atandığını tutan ilişki tablosu (çok-çoğa) | Planned |
| `ConstructionUpdate` | İnşaat ilerleme güncellemeleri (bkz. Bölüm 7 — REPLIT_CONTEXT.md'de "tamamlandı" görünüyor ancak şemada yok) | Planned / Doğrulama bekliyor |
| `ConstructionMilestone` | İnşaat kilometre taşları (bkz. Bölüm 7) | Planned / Doğrulama bekliyor |
| `DeliveryFile` | Teslim süreci dosya/kayıtları (bkz. Bölüm 7) | Planned / Doğrulama bekliyor |
| `NoiseComplaint` (Gürültü Bildirimi) | Anonim gürültü bildirimi modülü (PROJECT_GUIDE.md §8) — şemada karşılık gelen bir model tespit edilmemiştir | Planned / Doğrulama bekliyor |

**Kural:** Bu tablo, bir migration gerçekleştiğinde ilgili satır bu bölümden çıkarılıp Bölüm 3'e (gerçek tablo referansı olarak) taşınacak şekilde güncellenir.

---

## 9. İlişkili Dokümanlar

| Doküman | İçerik |
|---|---|
| `PROJECT_GUIDE.md` | Vizyon, misyon, iş modeli — anayasa |
| `ARCHITECTURE.md` | Genel teknik mimari |
| `API.md` | Endpoint envanteri (sıradaki doküman) |
| `BUSINESS_RULES.md` | Detaylı iş kuralları |
| `SECURITY.md` | Tehdit modeli, KVKK uyumluluğu |
