# ROADMAP.md — Sprint Yol Haritası

> **Forensic Audit doğrulandı (09 Temmuz 2026).** Bu yol haritası, `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md` raporunun bulgularına göre gerçek repository durumundan yeniden oluşturulmuştur. Önceki sprint sıralaması (REPLIT_CONTEXT.md eski sürümü), doğrulanamayan modülleri "tamamlandı" gösteriyordu; bu doküman o hatayı düzeltir.
> **Repository, tek gerçek kaynak (Source of Truth) kabul edilir.** Bir sprint burada "Tamamlandı" olarak işaretlenmeden önce, ilgili kod/migration/route kanıtı gösterilmelidir.

Son güncelleme: 09 Temmuz 2026
Versiyon: 1.0

---

## Durum Tanımları

| Durum | Anlamı |
|---|---|
| **Tamamlandı** | Kod, migration ve route seviyesinde doğrulanmıştır |
| **Devam Ediyor** | Kısmen kodlanmış, aktif geliştirme sürüyor |
| **Planned** | Henüz kodlanmamış, hedef sprint belirlenmiştir |

---

## Geçmiş Sprintler (Repository'den Doğrulanmış — Tamamlandı)

### Sprint A — Temel Altyapı ve Güvenlik
**Durum: Tamamlandı**

* Multi-tenant temel yapı (`Site`, `User`, `siteId` izolasyonu)
* Rol sistemi (admin, resident, security, merchant, contractor)
* Audit Log (`PaymentAuditLog`)
* Soft Delete (`Site.deletedAt`, `User.deletedAt`)
* Finans modülü (`Payment`, `UserPayment`, `Expense` — unit-bazlı ve kullanıcı-bazlı aidat takibi)
* Sohbet modülü (`Chat`, `Message`, `ChatParticipant`)
* Kargo modülü (`Package`)
* Esnaf modülü (`Vendor`, `VendorCategory`, `VendorRequest`)
* Bildirim/duyuru modülü (`Notification`, `NotificationRead`)
* Abonelik/SaaS altyapısı (`Plan`, `Subscription`)

Kanıt: `DATABASE.md` §3, `artifacts/api-server/prisma/migrations/20260531214226_init` ve sonraki migration'lar.

---

### Sprint B — Üretime Hazırlık (Phase 11 Aktivasyonu)
**Durum: Tamamlandı**

* Arşivleme scheduler'ı (node-cron, günlük 03:00 Europe/Istanbul)
* NotificationService → QueueService → PushService pipeline'ının gerçek route'lara bağlanması
* `requireActiveSubscription()` middleware'inin 5 kritik POST endpoint'inde aktif edilmesi
* Sentry entegrasyonu (graceful DSN fallback ile)
* Observability düzeltmesi (Pino logging — userId/siteId/role/requestId)

Kanıt: `PHASE11_VALIDATION_REPORT.md`, `.agents/memory/phase11-activation.md`.

---

## Şu Anki Sprint

### Sprint C — Dokümantasyon Hattının Kurulması
**Durum: Devam Ediyor**

* `REPLIT_CONTEXT.md` — Tamamlandı, forensic audit'e göre düzeltildi
* `PROJECT_GUIDE.md` — Tamamlandı, forensic audit'e göre düzeltildi
* `ARCHITECTURE.md` — Tamamlandı
* `DATABASE.md` — Tamamlandı
* `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md` — Tamamlandı
* `ROADMAP.md` — Tamamlandı (bu doküman)
* `API.md` — Planned (sıradaki)
* `BUSINESS_RULES.md` — Planned
* `SECURITY.md` — Planned
* `CHANGELOG.md` — Planned

---

## Planlanan Sprintler (Kod Geliştirme)

Aşağıdaki sıralama, forensic audit sonrası **gerçek repository durumuna göre** yeniden düzenlenmiştir. Construction/Delivery/Noise modülleri, önceki dokümanlarda iddia edilenin aksine sıfırdan geliştirilecektir.

### Sprint 1 — Noise Platform (Gürültü Bildirimi)
**Durum: Planned**
**Hedef:**
* `NoiseComplaint` veri modeli (Prisma migration)
* Anonim gönderim mekanizması (gönderen kimliği DB'de dahi ayrıştırılmış/maskelenmiş tutulur)
* Günde 1 bildirim limiti (rate limit, kullanıcı bazlı)
* KVKK uyumluluk kontrolü (consent akışıyla entegrasyon — `User.consentGiven/consentAt`)
* İlgili route grubu ve mobile ekranları

**Neden ilk sırada:** En küçük kapsamlı, bağımsız (diğer planlı modüllere bağımlı değil) ve KVKK ilkesinin erken doğrulanması gereken modül.

---

### Sprint 2 — Construction Platform (İnşaat Modülü) — Temel
**Durum: Planned**
**Hedef:**
* `ConstructionUpdate` veri modeli (Prisma migration) — `siteId`, `contractorId`, içerik, yayın durumu
* `ConstructionMilestone` veri modeli (Prisma migration)
* Contractor rolü için temel route grubu (`POST/GET /construction-updates`, `/construction-milestones`)
* Contractor → yalnızca kendi projesi kısıtlaması (IDOR koruması, multi-tenant izolasyon kuralına uygun)
* Resident tarafında yalnızca yayınlanmış güncellemelerin görünmesi

---

### Sprint 3 — Construction Platform — Contractor Experience
**Durum: Planned**
**Hedef:**
* Contractor Dashboard (mobile)
* Haftalık güncelleme akışı, fotoğraf yükleme (R2 entegrasyonu)
* Milestone yönetimi arayüzü
* Taslak kaydetme / yayınlama (draft → publish) durum makinesi
* Ortak component'lerin (Timeline, ProgressCard, PhaseBadge, EmptyState, ErrorState, SectionHeader) bu modülde kullanılması

**Not:** Bu sprint'in adı önceki dokümanlarda "Sprint 2-B" idi; ancak temel veri modeli (Sprint 2) henüz mevcut olmadığından, bu sprint mevcut haliyle **başlatılamaz**. Sprint 2 tamamlanmadan Sprint 3'e geçilmez.

---

### Sprint 4 — Delivery Platform (Teslim Modülü) — Temel
**Durum: Planned**
**Hedef:**
* `DeliveryFile` veri modeli (Prisma migration)
* Teslim süreci route grubu
* `Site.phase = delivery` geçişiyle entegrasyon
* Resident tarafında teslim durumu görünürlüğü

---

### Sprint 5 — Delivery Experience (Genişletme)
**Durum: Planned**
**Hedef:**
* Dijital teslim sözleşme akışı
* Garanti takibi (`Warranty` — bkz. DATABASE.md §8, Planned)
* Destek talebi entegrasyonu

---

### Sprint 6 — Ortak Pazar (Marketplace)
**Durum: Planned**
**Hedef:**
* Esnaf-sakin eşleştirme akışının genişletilmesi (mevcut `Vendor`/`VendorRequest` temelinin üzerine)
* Komisyon/işlem bazlı gelir modeli altyapısı
* Reklam gösterimi altyapısı (bkz. PROJECT_GUIDE.md §6)

---

### Sprint 7 — Push Notification Derinleştirme
**Durum: Planned**
**Hedef:**
* Mevcut `PushService`/`QueueService` altyapısının (bkz. ARCHITECTURE.md §14, Tamamlandı) Redis/BullMQ tabanlı kalıcı kuyruğa taşınması
* Bildirim tercihleri (kullanıcı bazlı susturma/kategori filtresi)

---

### Sprint 8 — Gerçek Zamanlı İletişim (Socket.IO Aktivasyonu)
**Durum: Planned**
**Hedef:**
* `WebSocketChatProvider`'ın (bkz. ARCHITECTURE.md §8, iskelet mevcut) gerçek `io` instance'ına bağlanması
* Sohbet ve bildirimlerde HTTP polling'den gerçek zamanlı akışa geçiş

---

## Planlanan Modüllerin Hedef Sprint Özeti

| Modül | Hedef Sprint | Durum |
|---|---|---|
| Noise Platform (Gürültü Bildirimi) | Sprint 1 | Planned |
| Construction Platform — Temel | Sprint 2 | Planned |
| Construction Platform — Contractor Experience | Sprint 3 | Planned |
| Delivery Platform — Temel | Sprint 4 | Planned |
| Delivery Experience — Genişletme | Sprint 5 | Planned |
| Ortak Pazar (Marketplace) | Sprint 6 | Planned |
| Push Notification Derinleştirme | Sprint 7 | Planned |
| Gerçek Zamanlı İletişim (Socket.IO) | Sprint 8 | Planned |

---

## Dokümantasyon Hattı Sprintleri

| Doküman | Hedef | Durum |
|---|---|---|
| `API.md` | Sprint C (şimdi) | Planned |
| `BUSINESS_RULES.md` | Sprint C (şimdi) | Planned |
| `SECURITY.md` | Sprint C (şimdi) | Planned |
| `CHANGELOG.md` | Sprint C (şimdi) | Planned |

---

## Güncelleme Kuralı

Bu doküman her sprint tamamlandığında güncellenir. Bir sprint "Planned"dan "Tamamlandı"ya geçmeden önce:
1. İlgili Prisma migration'ın var olduğu doğrulanır.
2. İlgili route/service dosyalarının var olduğu doğrulanır.
3. Kanıt (dosya yolu veya migration adı) bu dokümana eklenir.

Bu üç adım tamamlanmadan hiçbir modül "Tamamlandı" olarak işaretlenmez.
