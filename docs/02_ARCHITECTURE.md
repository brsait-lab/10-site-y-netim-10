# ARCHITECTURE.md — Teknik Mimari Referansı

> Bu doküman, Site Yönetim Sistemi'nin teknik mimarisini tanımlayan ana referans dokümandır.
> Hem yeni geliştiriciler hem de yeni Replit AI oturumları, kod tabanına dokunmadan önce bu dokümanı okumalıdır.
> **Canlı bir dokümandır** — mimaride değişiklik yapıldığında bu dosya da güncellenir.

Son güncelleme: 09 Temmuz 2026
Versiyon: 1.0

---

## 1. Genel Sistem Mimarisi

```
                        ┌─────────────────────┐
                        │   PostgreSQL (DB)    │
                        └──────────┬───────────┘
                                   │ Prisma ORM
                        ┌──────────▼───────────┐
                        │   API Server          │
                        │  (Node.js / Express)  │◄──── Cloudflare R2 (dosya depolama)
                        └──────────┬───────────┘
                                   │ REST (OpenAPI sözleşmesi)
                    ┌──────────────┼──────────────┐
                    │                             │
          ┌─────────▼─────────┐        ┌──────────▼──────────┐
          │   Mobile (Expo)    │        │   Web (Expo Web)     │
          │  React Native      │        │                      │
          └────────────────────┘        └──────────────────────┘

  Orval codegen: openapi.yaml → React Query hooks + Zod şemaları
  (backend ve client'lar aynı sözleşmeden üretilir)
```

Sistem, **contract-first** (sözleşme öncelikli) bir API tasarımına dayanır: `lib/api-spec/openapi.yaml` tek doğruluk kaynağıdır (single source of truth). Hem backend validasyonu hem de client tarafı hook'lar bu sözleşmeden otomatik üretilir.

---

## 2. Backend Mimarisi

**Konum:** `artifacts/api-server`

- **Framework:** Node.js + Express (TypeScript, strict mode)
- **Giriş noktaları:**
  - `src/index.ts` — server başlatma, scheduler ve Sentry init
  - `src/app.ts` — Express middleware zinciri (Helmet, CORS, Pino HTTP logging, global rate limiting)
- **Katmanlı yapı:**
  - `src/routes/` — domain bazlı Express router'lar (`auth.ts`, `payments.ts`, `sites.ts`, `notifications.ts`, `expenses.ts`, `packages.ts`, `vendors.ts` vb.)
  - `src/services/` — iş mantığı servisleri (`NotificationService`, `QueueService`, `PushService`, `ChatService`)
  - `src/middlewares/` — güvenlik ve doğrulama katmanı (`requireAuth.ts`, `requireRole.ts`, `requireActiveSubscription.ts`)
  - `src/lib/` — paylaşılan yardımcılar: `prisma.ts` (DB client), `auth.ts` (JWT), `audit.ts` (denetim kaydı), `scheduler.ts` (node-cron işleri), `secrets.ts` (env doğrulama)
- **Build:** esbuild (`build.mjs`) ile tek dosyaya bundle edilir (`dist/index.mjs`); native/ESM-only bağımlılıklar (`@sentry/node`, `@sentry/core`, Prisma client vb.) external bırakılır.

### Katman Sorumluluk Ayrımı

```
Route (HTTP giriş/çıkış, validasyon)
   → Middleware (auth, role, subscription kontrolü)
      → Service (iş mantığı, birden fazla route'un paylaştığı akışlar)
         → Prisma (veri erişimi)
```

Kural: Route'lar doğrudan karmaşık iş mantığı içermez; tekrar kullanılabilir akışlar (bildirim gönderme, ödeme audit'i, arşivleme) servis katmanına taşınır.

---

## 3. Mobile Mimarisi

**Konum:** `artifacts/mobile`

- **Framework:** Expo + Expo Router (dosya tabanlı routing)
- **Rol bazlı route grupları:**
  - `(admin)/` — yönetici dashboard ve yönetim ekranları
  - `(resident)/` — sakin ekranları (ödeme, sohbet, duyuru)
  - `(merchant)/` — esnaf profil ve talep ekranları
  - `(security)/` — kargo ve ziyaretçi yönetimi
- **Veri erişimi:** `@workspace/api-client-react` içindeki Orval-üretilmiş React Query hook'ları üzerinden; elle yazılmış fetch/axios çağrısı kullanılmaz.
- **State yönetimi:**
  - `context/AuthContext.tsx` — oturum/kullanıcı state'i
  - `context/DataContext.tsx` — global uygulama state'i
- **Push Notification:** Expo Push Token altyapısı, mobil tarafta kayıt; gönderim backend `PushService` üzerinden.

---

## 4. Web Mimarisi

Expo Web, mobile ile **aynı kod tabanını** paylaşır (Expo Router + React Native Web). Ayrı bir web-specific codebase yoktur; platform farkları gerektiğinde `Platform.OS` kontrolü veya `.web.tsx` dosya uzantısı ile yönetilir. Bu, mobil ve web arasında UI/UX ve iş mantığı tutarlılığını garanti eder.

---

## 5. Monorepo Yapısı

pnpm workspace tabanlı monorepo:

```
/
├── artifacts/
│   ├── api-server/         → Express API (backend)
│   ├── mobile/             → Expo uygulaması (mobile + web)
│   └── mockup-sandbox/     → Canvas/tasarım önizleme ortamı
├── lib/
│   ├── api-spec/           → openapi.yaml (tek doğruluk kaynağı) + orval.config.ts
│   ├── api-client-react/   → Orval'dan üretilen React Query hook'ları
│   └── api-zod/            → Orval'dan üretilen Zod şemaları (backend validasyonu)
├── REPLIT_CONTEXT.md
├── PROJECT_GUIDE.md
└── ARCHITECTURE.md (bu dosya)
```

Paylaşılan paketler (`lib/*`) hem backend hem client tarafından tüketilir; bu sayede API sözleşmesi tek bir yerden yönetilir ve tip güvenliği uçtan uca korunur.

---

## 6. Prisma / PostgreSQL

- **ORM:** Prisma
- **Veritabanı:** PostgreSQL
- **Şema konumu:** `artifacts/api-server/prisma/schema.prisma`

### Ana Modeller

| Model | Rol |
|---|---|
| `Site` | Tenant (kiracı) kök varlığı; `phase` alanı (sales/construction/delivery/living) burada tutulur |
| `User` | Site'a bağlı kullanıcı; `role`, `sessionVersion`, `deletedAt` alanları |
| `Payment` / `UserPayment` | `Payment` ana kayıt (ör. aylık aidat), `UserPayment` kullanıcı/birim bazlı ödeme durumu (`pending`, `paid`) |
| `Expense` | Site giderleri |
| `PaymentAuditLog` | Finansal işlemler için denetim kaydı |
| `Chat` / `Message` / `ChatParticipant` | Sohbet sistemi |
| `Package` | Kargo takibi |
| `ConstructionUpdate` / `ConstructionMilestone` | İnşaat süreci modülü |
| `DeliveryFile` | Teslim süreci modülü |
| `Plan` / `Subscription` | SaaS abonelik modeli |

**Multi-tenant kural:** Her tenant-özel model bir `siteId` alanı taşır. Bu, izolasyonun temel taşıdır (bkz. Bölüm 12).

---

## 7. Redis

`package.json` içinde `@upstash/redis` bağımlılığı mevcuttur ve `build.mjs`'de referans edilir; ancak **şu an aktif olarak kullanılmamaktadır**.

Mevcut durum: `QueueService.ts` içindeki kuyruk, `InMemoryQueueProvider` ile çalışır (tek process, process-in-memory kuyruk).

**Planlanan geçiş:** Trafik/ölçek arttıkça `InMemoryQueueProvider`, Redis-backed bir kuyruk sağlayıcısına (BullMQ gibi) taşınacak. `QueueService` bu geçişi kolaylaştıracak şekilde soyutlanmıştır (provider interface pattern).

---

## 8. Socket.IO — Gerçek Zamanlı İletişim

`socket.io` bağımlılığı projede mevcuttur. `ChatService.ts` içinde `WebSocketChatProvider` **iskelet (scaffold)** halinde tanımlıdır ancak henüz gerçek bir `io` instance'ına bağlanmamıştır.

**Mevcut durum:** Sohbet sistemi HTTP polling ile çalışmaktadır.

**Planlanan geçiş:** Site sayısı ölçek eşiğini (yaklaşık 100 site) aştığında, `WebSocketChatProvider` aktive edilerek gerçek zamanlı, düşük gecikmeli sohbet ve bildirim akışına geçilecektir. Geçiş, `ChatService` soyutlaması sayesinde route/iş mantığı katmanını etkilemeden yapılabilecek şekilde tasarlanmıştır.

---

## 9. OpenAPI ve Orval — API Sözleşmesi ve Codegen

**Contract-first akış:**

1. `lib/api-spec/openapi.yaml` — API sözleşmesi elle/araçla güncellenir (tek doğruluk kaynağı).
2. `lib/api-spec/orval.config.ts` — Orval yapılandırması, sözleşmeden iki farklı çıktı üretir:
   - `lib/api-client-react/src/generated/` → React Query hook'ları (mobile/web tüketir)
   - `lib/api-zod/src/generated/` → Zod şemaları (backend request/response validasyonunda kullanılır)

**Kural:** API sözleşmesi değiştiğinde önce `openapi.yaml` güncellenir, ardından codegen çalıştırılır. Elle yazılmış, sözleşmeyle senkron olmayan client kodu tutulmaz.

---

## 10. Authentication (Kimlik Doğrulama)

- **Yöntem:** JWT tabanlı (`src/lib/auth.ts`)
- **Session Versioning:** `User.sessionVersion` alanı hem DB'de hem JWT payload'ında tutulur. Bir güvenlik olayı (ör. yönetim devri, şifre değişikliği, hesap askıya alma) gerçekleştiğinde bu değer artırılır ve o kullanıcıya ait **tüm mevcut token'lar geçersiz hale gelir** (`src/middlewares/requireAuth.ts` kontrol eder).
- **Fallback güvenliği:** Geliştirme ortamında `JWT_SECRET` ayarlı değilse built-in fallback kullanılır; production'a alınmadan önce mutlaka gerçek bir secret set edilmelidir (`src/lib/secrets.ts` bu durumu uyarı olarak loglar).

---

## 11. Authorization (Yetkilendirme)

- **RBAC (Role-Based Access Control):** `src/middlewares/requireRole.ts` — endpoint bazlı rol kısıtlaması (`admin`, `resident`, `security`, `merchant`, `contractor`).
- **Abonelik bazlı yetkilendirme:** `requireActiveSubscription()` middleware'i, kritik yazma endpoint'lerinde (ödeme, gider, duyuru, paket, esnaf talebi) abonelik durumunu kontrol eder. `past_due`/`suspended`/`cancelled` durumunda 402 döner (bkz. PROJECT_GUIDE.md Bölüm 6).
- **Kaynak bazlı yetki (object-level):** Her route, işlem yapılan kaydın `siteId`'sinin (ve gerekirse `userId`/`contractorId`'sinin) istek sahibiyle eşleştiğini doğrular — bu IDOR korumasının temelidir.

---

## 12. Multi-Tenant Mimarisi

İzolasyon **veritabanı şeması seviyesinde değil, sorgu (query) seviyesinde** uygulanır (row-level tenancy, shared schema).

- Her tenant-özel model (`User`, `Payment`, `Chat`, `Package` vb.) bir `siteId` alanı taşır.
- JWT payload'ından çıkarılan `req.authUser.siteId`, **her Prisma sorgusuna** `where: { siteId }` olarak enjekte edilir.
- Bu sayede bir kullanıcı, ilgili kaydın UUID'sini bilse dahi başka bir site'a ait veriye erişemez.

**Kritik kural:** Yeni bir route veya servis yazılırken, tenant-özel bir model sorgulanıyorsa `siteId` filtresi **atlanamaz**. Bu, code review'da her zaman kontrol edilmesi gereken bir güvenlik gereğidir.

---

## 13. Site Yaşam Döngüsü Mimarisi

`Site.phase` alanı dört durumu temsil eder:

```
sales → construction → delivery → living
```

- Faz geçişleri **tek yönlüdür**; geri dönüş yoktur (veri bütünlüğü kuralı, bkz. PROJECT_GUIDE.md Bölüm 5).
- `construction` fazında `ConstructionUpdate` ve `ConstructionMilestone` modelleri; `delivery` fazında `DeliveryFile` modeli devreye girer.
- Her faz geçişi audit log'a işlenir.
- Rol bazlı görünürlük fazla ilişkilidir: `contractor` yalnızca kendi projesinin `construction`/`delivery` verilerini görür; `resident` yalnızca yayınlanmış içerikleri görür.

---

## 14. Push Notification Mimarisi

```
Route (POST /notifications)
   → NotificationService.send()
        → DB'ye bildirim kaydı yazılır
        → QueueService.enqueue({ type: "push_notification", ... })
             → (InMemoryQueueProvider) setImmediate ile asenkron işlenir
                  → PushService.sendToTargets()
                       → DB'den Expo push token'ları çekilir
                       → Expo Push API'ye 100'lük chunk'lar halinde gönderilir
```

Bu pipeline sayesinde bildirim gönderimi route'u bloklamaz; hata durumunda kuyruk katmanı yeniden deneme (retry) mantığı için genişletilebilir bir nokta sağlar.

---

## 15. Dosya Depolama (Cloudflare R2)

- **SDK:** `@aws-sdk/client-s3` (R2, S3 uyumlu API sunar)
- **Yöntem:** Presigned URL — sunucu 5 dakikalık süreyle geçerli bir yükleme URL'i üretir, client dosyayı doğrudan R2'ye yükler (sunucu üzerinden proxy'lenmez, sunucu yükü azalır).
- **Path deseni:** `receipts/${siteId}/${userId}/${timestamp}-${random}.ext` — tenant ve kullanıcı izolasyonu dosya yolunda da korunur.
- **Yapılandırılmamışsa:** R2 env değişkenleri (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`) eksikse sistem "URL paste modu"na düşer (geliştirme/fallback davranışı) ve bu durum başlangıçta loglanır.

---

## 16. Audit Log (Denetim Kaydı)

- Merkezi yardımcı: `src/lib/audit.ts`
- Kritik işlemler (finansal işlemler, kullanıcı silme, yönetim devri) `PaymentAuditLog` tablosuna yazılır.
- Prisma transaction desteği vardır — veri değişikliği ile audit kaydı **atomik** olarak (ya ikisi de başarılı, ya ikisi de başarısız) gerçekleşir.
- Amaç: her kritik işlemin kim tarafından, ne zaman, hangi bağlamda yapıldığının geriye dönük izlenebilir olması (KVKK ve iş güvenliği için zorunlu).

---

## 17. Soft Delete

- `Site`, `User` gibi modellerde `deletedAt` alanı bulunur.
- Silme işlemleri fiziksel `DELETE` yerine `UPDATE ... SET deletedAt = now()` olarak uygulanır.
- Tüm okuma sorguları `deletedAt: null` filtresiyle çalışır; silinmiş kayıtlar normal akışta görünmez ama denetim/geri yükleme için veri kaybolmaz.
- **Kural:** Yeni bir model eklenirken kalıcı silme ihtiyacı yoksa varsayılan olarak soft delete deseni uygulanır.

---

## 18. Cache Katmanı

Şu an için ayrı bir cache katmanı (Redis cache, in-memory LRU vb.) **aktif değildir**. Sorgular doğrudan PostgreSQL üzerinden çalışır.

**Planlanan:** Redis'in kuyruk katmanına entegrasyonuyla birlikte, sık erişilen ve az değişen veriler (ör. `Plan` listesi, site meta bilgisi) için bir cache katmanı değerlendirilecektir. Bu, Bölüm 7'deki Redis geçişiyle birlikte ele alınacaktır.

---

## 19. Gerçek Zamanlı İletişim

Bkz. Bölüm 8 (Socket.IO). Özet: şu an HTTP polling, gelecekte Socket.IO tabanlı gerçek zamanlı iletişime geçiş planlanıyor. Push notification akışı (Bölüm 14) zaten asenkron/kuyruk tabanlı çalışmaktadır ve bu iki mekanizma birbirini tamamlar (push = uygulama kapalıyken bildirim, socket = uygulama açıkken anlık güncelleme).

---

## 20. Güvenlik Katmanları

Uçtan uca savunma katmanları (defense in depth):

1. **Ağ/HTTP katmanı:** Helmet (güvenlik header'ları), CORS politikası, global rate limiting.
2. **Kimlik doğrulama:** JWT + session versioning (Bölüm 10).
3. **Yetkilendirme:** RBAC + abonelik durumu + kaynak bazlı (object-level) kontrol (Bölüm 11).
4. **Tenant izolasyonu:** Her sorguda zorunlu `siteId` filtresi (Bölüm 12).
5. **Veri bütünlüğü:** Soft delete + audit log (Bölüm 16-17).
6. **Hata izleme:** Sentry (DSN varsa aktif; production'da zorunlu), uncaughtException/unhandledRejection/500 hataları yakalanır.
7. **Gözlemlenebilirlik:** Pino structured logging; her log kaydı `requestId`, `userId`, `siteId`, `role` içerir — hassas veri (şifre, IBAN, token) loglanmaz.
8. **Secrets yönetimi:** `src/lib/secrets.ts` başlangıçta kritik env değişkenlerinin (JWT_SECRET, IBAN_SECRET, R2 kimlik bilgileri) varlığını kontrol eder ve eksikse açıkça uyarı loglar; production'a fallback değerlerle çıkılmaması gerektiği vurgulanır.

Detaylı tehdit modeli ve KVKK uyumluluğu için bkz. `SECURITY.md`.

---

## 21. Gelecekte Eklenecek Servisler

| Servis | Amaç | Durum |
|---|---|---|
| Redis (BullMQ) | Kuyruk katmanının ölçeklenebilir hale getirilmesi | Planlandı — `QueueService` provider pattern ile hazır |
| Socket.IO (WebSocketChatProvider) | Gerçek zamanlı sohbet/bildirim | İskelet mevcut, aktivasyon bekliyor |
| Ödeme sağlayıcı entegrasyonu (Stripe/iyzico) | Gerçek SaaS ödeme tahsilatı | Planlandı — `Subscription` modeli hazır, işlemci entegre değil |
| Cache katmanı | Sık erişilen verilerde performans | Planlandı — Redis geçişiyle birlikte |
| Ayrı arşiv tablosu | Arşivlenen kayıtların ayrı tabloya taşınması (şu an silinip arşivlenmiyor) | Planlandı |
| AI destekli servisler | Akıllı bildirim önceliklendirme, talep sınıflandırma | Vizyon aşaması (bkz. PROJECT_GUIDE.md Bölüm 12) |

---

## 22. İlişkili Dokümanlar

| Doküman | İçerik |
|---|---|
| `PROJECT_GUIDE.md` | Vizyon, misyon, iş modeli, iş kuralları — anayasa |
| `DATABASE.md` | Detaylı veri modeli ve şema ilişkileri (sıradaki doküman) |
| `API.md` | Endpoint envanteri ve sözleşmeler |
| `BUSINESS_RULES.md` | Faz geçişleri, abonelik kuralları, rol yetkilerinin detaylı iş kuralı listesi |
| `SECURITY.md` | Tehdit modeli, KVKK uyumluluğu detayları |
