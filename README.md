# Site Yönetim Sistemi

## Proje Tanıtımı

Site Yönetim Sistemi, çok siteli (multi-tenant) konut/iş yeri topluluklarının aidat, gider, bildirim, sohbet, kargo ve esnaf süreçlerini tek bir platformda yönetmesini sağlayan bir Express/Prisma API ve Expo tabanlı mobil uygulamadan oluşan bir sistemdir. Proje, her adımı repository'deki çalışan koddan doğrulanan (forensic audit ile denetlenmiş) bir dokümantasyon disipliniyle geliştirilmektedir: burada "tamamlandı" denen her özellik gerçekten çalışır, planlanan her özellik açıkça "Planned" olarak işaretlenir.

---

## Temel Özellikler

* **Çok Kiracılı (Multi-Tenant)** — her site bağımsız bir kiracıdır; tüm veri erişimi `siteId` ile izole edilir, admin dahil hiçbir rol başka bir siteye ait veriye erişemez.
* **Site Yönetimi** — site oluşturma, join-code ile katılım, banka/IBAN bilgisi (şifreli) yönetimi.
* **Aidat Yönetimi** — unit/kullanıcı bazlı aidat ve gider kalemi oluşturma, dekont yükleyerek ödeme bildirimi, admin onay/red akışı, manuel tahsilat, iptal ve tam audit log.
* **Bildirim Sistemi** — rol ve tip bazlı kısıtlamalı bildirim gönderimi, okundu takibi, push bildirim pipeline'ı (NotificationService → QueueService → PushService).
* **Sohbet** — katılımcı bazlı, site izolasyonlu, otomatik hassas veri maskelemeli (telefon/e-posta/IBAN) mesajlaşma (HTTP polling ile).
* **Güvenlik** — JWT tabanlı kimlik doğrulama, sunucu-taraflı oturum geçersiz kılma (`sessionVersion`), rol bazlı yetkilendirme, rate limiting, AES-256-GCM ile IBAN şifreleme, merkezi audit log.
* **Esnaf Yönetimi** — esnaf profili oluşturma, kategori bazlı keşif, site sakinlerinden gelen hizmet taleplerinin yönetimi.

### Planned

* **Construction Platform** — inşaat süreci ilerleme paylaşımı ve milestone takibi.
* **Delivery Platform** — dijital teslim süreci ve teslim dosyası yönetimi.
* **Noise Platform** — kalıcı, tamamen anonim gürültü şikayeti modeli.
* **Marketplace** — esnaf-sakin etkileşiminin işlem/komisyon bazlı bir pazar yerine dönüştürülmesi.
* **AI Assistant** — akıllı bildirim önceliklendirme ve otomatik talep sınıflandırma gibi yapay zekâ destekli özellikler.

---

## Teknoloji

* **Node.js** — çalışma zamanı ortamı.
* **Express** — API sunucusu (Express 5).
* **Prisma** — ORM (PostgreSQL şeması, migration yönetimi).
* **PostgreSQL** — birincil veritabanı.
* **Redis** — *Planned.* Bugün kuyruk (`QueueService`) bellek-içi (in-memory) çalışır; kod içi yorumlarda Redis/BullMQ'ya geçiş gelecek adım olarak belirtilmiştir, henüz implement edilmemiştir.
* **Socket.IO** — *Planned.* Paket bağımlılığı mevcuttur ve bir `WebSocketChatProvider` iskeleti yazılmıştır, ancak sunucu tarafında hiçbir Socket.IO instance'ı çalıştırılmamaktadır; gerçek zamanlı iletişim bugün HTTP polling ile sağlanır.
* **React Native** — mobil uygulama arayüz katmanı.
* **Expo** — mobil geliştirme ve build altyapısı.
* **Expo Router** — mobil uygulamada dosya tabanlı yönlendirme.

---

## Proje Yapısı

Proje, pnpm workspaces ile yönetilen bir monorepo'dur:

```
/
├── artifacts/                # Bağımsız çalıştırılabilir uygulamalar (her biri kendi workflow'una sahiptir)
│   ├── api-server/           # Express + Prisma API sunucusu
│   ├── mobile/                # Expo/React Native mobil uygulama
│   └── mockup-sandbox/       # Tasarım/komponent önizleme ortamı (canvas için)
├── lib/                       # Paylaşılan, workspace içi paketler
│   ├── api-client-react/     # Mobil/istemci için üretilen API hook'ları
│   ├── api-spec/              # OpenAPI şeması ve codegen kaynağı
│   ├── api-zod/                # Zod şemaları (OpenAPI'den türetilmiş)
│   └── db/                    # Prisma şeması ve veritabanı paketi
├── scripts/                    # Depo geneli yardımcı script'ler (örn. post-merge kurulum)
├── *.md                        # Kök dizindeki resmi dokümantasyon seti (bkz. Dokümantasyon bölümü)
└── package.json                # Monorepo kök yapılandırması (pnpm workspaces)
```

Her `artifacts/` dizini bağımsız bir servis olarak çalışır ve kendi `package.json`'ına sahiptir; `lib/` altındaki paketler bu servisler arasında paylaşılır (workspace bağımlılığı olarak, `workspace:*`).

---

## Roller

* **Admin** — site yönetimi, aidat/gider oluşturma-onaylama, kullanıcı onayı/silme, admin devri.
* **Resident** — kendi aidat/ödeme takibi, bildirim/sohbet/esnaf talebi oluşturma.
* **Security** — kargo kaydı, operasyonel bildirim gönderimi (finansal modüllere erişimi yoktur).
* **Merchant** — site-bağımsız (global) esnaf profili; kendisine atanan taleplerin yönetimi.
* **Contractor** — *Planned geliştirme aşamasında.* Rol, kimlik doğrulama ve genel yetkilendirme katmanında tanımlıdır, ancak inşaat/teslim sürecine özgü hiçbir iş kuralı veya veri modeli henüz implement edilmemiştir; contractor bugün fiilen resident'a benzer geniş bir erişime sahiptir. Proje-bazlı izolasyon ve inşaat-özel yetkiler yol haritasında planlanmıştır.

---

## Dokümantasyon

Bu projenin resmi dokümantasyon seti, `docs/` klasöründe okunma sırasına göre numaralandırılmış dosyalarda tutulur. Tüm dokümanlar, çalışan kod üzerinden doğrulanmıştır ve "canlı doküman" olarak güncellenmeye devam eder:

* [`docs/00_PROJECT_GUIDE.md`](./docs/00_PROJECT_GUIDE.md) — Proje geliştirme rehberi.
* [`docs/01_REPLIT_CONTEXT.md`](./docs/01_REPLIT_CONTEXT.md) — Replit ortamına özgü bağlam ve kurulum notları.
* [`docs/02_ARCHITECTURE.md`](./docs/02_ARCHITECTURE.md) — Sistem mimarisi, servis sınırları, teknoloji tercihleri.
* [`docs/03_DATABASE.md`](./docs/03_DATABASE.md) — Veritabanı şeması, modeller, ilişkiler.
* [`docs/04_API.md`](./docs/04_API.md) — Tüm API endpoint'leri, yetkilendirme matrisi, request/response sözleşmeleri.
* [`docs/05_BUSINESS_RULES.md`](./docs/05_BUSINESS_RULES.md) — Rol bazlı iş kuralları, site yaşam döngüsü, aidat/bildirim/sohbet/esnaf kuralları.
* [`docs/06_SECURITY.md`](./docs/06_SECURITY.md) — Kimlik doğrulama, yetkilendirme, çok kiracılı güvenlik, KVKK, tehdit modeli.
* [`docs/07_ROADMAP.md`](./docs/07_ROADMAP.md) — Doğrulanmış geçmiş sprint'ler ve planlanan gelecek modüller.
* [`docs/08_CHANGELOG.md`](./docs/08_CHANGELOG.md) — Gerçek commit geçmişinden üretilmiş sürüm/değişiklik kaydı.
* [`docs/09_FORENSIC_AUDIT.md`](./docs/09_FORENSIC_AUDIT.md) — Construction/Delivery modüllerine ilişkin kod-doğrulama denetim raporu.
* [`DOCUMENTATION_UPDATE_REPORT.md`](./DOCUMENTATION_UPDATE_REPORT.md) — Dokümantasyon güncelleme geçmişi özeti (kök dizinde kalmıştır, numaralı sıraya dahil değildir).

---

## Kurulum

1. Bağımlılıkları yükleyin (pnpm zorunludur):
   ```
   pnpm install
   ```
2. Gerekli ortam değişkenini tanımlayın: `DATABASE_URL` (PostgreSQL bağlantı dizesi). Production ortamında ayrıca `JWT_SECRET`, `SESSION_SECRET`, `IBAN_SECRET` (her biri en az 32 karakter, birbirinden farklı) zorunludur; geliştirme ortamında bu üçü için dahili fallback değerler kullanılır (üretime alınmadan önce mutlaka değiştirilmelidir).
3. API sunucusunu başlatın:
   ```
   pnpm --filter @workspace/api-server run dev
   ```
4. Mobil uygulamayı başlatın:
   ```
   pnpm --filter @workspace/mobile run dev
   ```
5. Veritabanı şema değişikliklerini uygulamak için:
   ```
   pnpm --filter @workspace/db run push
   ```
6. Tüm paketlerde tip kontrolü çalıştırmak için:
   ```
   pnpm run typecheck
   ```

Dosya yükleme (dekont/belge) özelliğinin çalışması için Cloudflare R2 ortam değişkenleri (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`) gereklidir; tanımlı değilse yükleme endpoint'i devre dışı kalır (`503`) ancak sistemin geri kalanı çalışmaya devam eder.

---

## Geliştirme Süreci

Proje, **sprint tabanlı** bir geliştirme modeliyle ilerler. Her sprint, bağımlılıkları netleştirilmiş, kapsamı kod-doğrulama ile teyit edilebilecek bir modül veya modül grubunu hedefler (örn. Gürültü Platformu → İnşaat temeli → Müteahhit Deneyimi → Teslim → Ortak Pazar → Push altyapısı → Gerçek zamanlı iletişim). Geçmiş sprint'ler, gerçekleşen commit geçmişiyle doğrulanmış olarak; gelecek sprint'ler ise bağımlılık sırasına göre planlanmış olarak ROADMAP.md'de izlenir. Her yeni özellik, ilgili dokümana (API.md, BUSINESS_RULES.md, SECURITY.md, DATABASE.md) kod-doğrulama tamamlandıktan sonra yansıtılır.

---

## Yol Haritası

Detaylı sprint planı, tamamlanmış/planlanan modüller ve aralarındaki bağımlılıklar için bkz. [`docs/07_ROADMAP.md`](./docs/07_ROADMAP.md).

---

## Lisans

License will be announced.
