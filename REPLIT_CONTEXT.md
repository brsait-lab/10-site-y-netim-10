# Site Yönetim Sistemi - REPLIT_CONTEXT

> **Forensic Audit doğrulandı (09 Temmuz 2026).**
> Bu dosyanın önceki sürümü, `ConstructionUpdate`, `ConstructionMilestone`, `DeliveryFile` ve `NoiseComplaint` modüllerini "tamamlandı" olarak listeliyordu. `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md` raporunda yapılan tam kapsamlı inceleme (tüm git geçmişi, tüm branch'ler, tüm migration'lar, tüm route/service dosyaları), bu dört modülün repository'de **hiç implement edilmediğini** kesin kanıtla göstermiştir. Bu doküman artık gerçek repository durumunu yansıtacak şekilde düzeltilmiştir. **Repository, bundan sonra tek gerçek kaynak (Source of Truth) kabul edilir** — bu dosyadaki hiçbir madde, kodda karşılığı doğrulanmadan "tamamlandı" olarak yazılamaz.

## Proje Özeti

Bu proje çok kiracılı (multi-tenant) bir Site Yönetim Platformudur.

Amaç:

* Site yönetimi
* Aidat yönetimi
* Duyuru sistemi
* Kargo yönetimi
* Esnaf yönetimi
* Sohbet sistemi
* Gürültü bildirimi *(Planned — bkz. Bölüm "Önemli Modüller")*
* İnşaat süreci yönetimi *(Planned — bkz. Bölüm "Önemli Modüller")*
* Teslim süreci yönetimi *(Planned — bkz. Bölüm "Önemli Modüller")*

tek bir platformda toplamak.

Uzun vadeli hedef:

Satış → İnşaat → Teslim → Yaşam döngüsünü yöneten Türkiye merkezli bir SaaS platformu oluşturmak.

---

# Teknoloji

Backend:

* Node.js
* Express
* Prisma
* PostgreSQL
* Redis *(bağımlılık mevcut, aktif kullanılmıyor — bkz. ARCHITECTURE.md §7)*
* Socket.IO *(bağımlılık mevcut, aktif kullanılmıyor — bkz. ARCHITECTURE.md §8)*

Mobil:

* React Native
* Expo
* Expo Router

Web:

* Expo Web

API:

* OpenAPI
* Orval Codegen

---

# Roller

* admin
* resident
* security
* merchant
* contractor

---

# Site Fazları

Site.phase

* sales
* construction
* delivery
* living

Faz geçişleri:

sales → construction → delivery → living

Geri dönüş yoktur.

**Not:** `Site.phase` alanı ve faz kavramı doğrulanmıştır (bkz. PROJECT_GUIDE.md, ARCHITECTURE.md §13). Ancak `construction` ve `delivery` fazlarına özgü veri modelleri (ConstructionUpdate, ConstructionMilestone, DeliveryFile) henüz mevcut değildir — bkz. "Önemli Modüller" bölümü.

---

# Gerçekleşen Sprintler (Repository'den Doğrulanmış)

Aşağıdaki liste, yalnızca kod tabanında (route, service, schema, migration) doğrulanabilen işleri içerir. Önceki sürümdeki "Sprint 0/1/2-A" listesi, doğrulanamayan maddeler (construction/delivery ile ilgili tüm kalemler) çıkarılarak düzeltilmiştir.

## Sprint A — Temel Altyapı ve Güvenlik

Tamamlandı (repository'den doğrulanmıştır)

* Multi-tenant temel yapı (Site, User, siteId izolasyonu)
* Rol sistemi (admin, resident, security, merchant, contractor)
* Audit Log (`PaymentAuditLog`)
* Soft Delete (`Site.deletedAt`, `User.deletedAt`)
* Finans modülü (Payment, UserPayment, Expense — unit-bazlı ve kullanıcı-bazlı aidat takibi)
* Sohbet modülü (Chat, Message, ChatParticipant)
* Kargo modülü (Package)
* Esnaf modülü (Vendor, VendorCategory, VendorRequest)
* Bildirim/duyuru modülü (Notification, NotificationRead)
* Abonelik/SaaS altyapısı (Plan, Subscription)

## Sprint B — Üretime Hazırlık (Phase 11 Aktivasyonu)

Tamamlandı (repository'den doğrulanmıştır)

* Arşivleme scheduler'ı (node-cron, günlük 03:00 Europe/Istanbul)
* NotificationService → QueueService → PushService pipeline'ının gerçek route'lara bağlanması
* `requireActiveSubscription()` middleware'inin 5 kritik POST endpoint'inde aktif edilmesi
* Sentry entegrasyonu (graceful DSN fallback ile)
* Observability düzeltmesi (Pino logging — userId/siteId/role/requestId)

---

# Devam Eden / Planlanan Sprintler

Bkz. `ROADMAP.md` — güncel sprint sıralaması ve hedefler artık bu dosyada değil, ayrı ve daha detaylı bir yol haritası dokümanında tutulur.

---

# Kurallar

## Güvenlik

* any kullanma
* IDOR oluşturma
* Soft Delete kullan
* Audit Log kullan
* KVKK kurallarına uy

## Kod Kalitesi

* node_modules değiştirme
* ortak component kullan
* TypeScript strict uyumlu geliştir
* Memory leak oluşturma
* Socket.IO eventlerinde unsubscribe kullan

## Mimari

* Multi Tenant yapı korunacak
* Site izolasyonu korunacak
* Contractor yalnızca kendi projesini görecek
* Resident yalnızca yayınlanan içerikleri görecek
* Admin her şeyi görebilecek

## Dokümantasyon

* Repository, tek gerçek kaynak (Source of Truth) kabul edilir.
* Kodda karşılığı olmayan hiçbir modül "tamamlandı" olarak yazılamaz.
* Bir modülün durumu değiştiğinde (Planned → In Progress → Completed), önce kod/migration doğrulanır, sonra doküman güncellenir — asla tersi değil.

---

# Tasarım

Renk:

#2E7D32

Stil:

* Minimal
* Premium
* Modern
* Mobile First

---

# Önemli Modüller

## Gürültü Bildirimi — **Planned**

Durum: Kodda ve migration geçmişinde karşılığı yoktur (bkz. `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md`, Bölüm 2.4). `notifications.ts` içinde yalnızca isim düzeyinde dolaylı bir iz bulunmaktadır; bağımsız bir modül olarak implement edilmemiştir.

Planlanan iş kuralları (geliştirme başladığında uygulanacak):

* Anonim çalışır.
* Gönderen görünmez.
* Günde 1 kez gönderilebilir.
* KVKK uyumludur.

Hedef sprint: bkz. `ROADMAP.md`

---

## Construction Module (İnşaat Modülü) — **Planned**

Durum: `ConstructionUpdate` ve `ConstructionMilestone` modelleri kodda, şemada ve migration geçmişinde bulunmamaktadır (bkz. `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md`, Bölüm 2.1-2.2). `Site.phase` alanındaki `construction` değeri mevcuttur, ancak bu faza özgü veri modeli henüz yoktur.

Hedef sprint: bkz. `ROADMAP.md`

---

## Delivery Module (Teslim Modülü) — **Planned**

Durum: `DeliveryFile` modeli kodda, şemada ve migration geçmişinde bulunmamaktadır (bkz. `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md`, Bölüm 2.3). `Site.phase` alanındaki `delivery` değeri mevcuttur, ancak bu faza özgü veri modeli henüz yoktur.

Dijital teslim süreci, modül geliştirildikten sonra genişletilecektir.

Hedef sprint: bkz. `ROADMAP.md`

---

# Yapılacaklar

Güncel ve detaylı sprint sıralaması artık `ROADMAP.md` dosyasında tutulur. Bu dosyadaki sprint listesi tekrarlanmaz; tek doğruluk kaynağı `ROADMAP.md`'dir.

Bu dosya (REPLIT_CONTEXT.md) yeni AI oturumlarında ilk okunacak dosyadır. Detaylı yol haritası için `ROADMAP.md`, iş kuralları/vizyon için `PROJECT_GUIDE.md`, mimari için `ARCHITECTURE.md`, veri modeli için `DATABASE.md` okunmalıdır.
