# Changelog

> **Forensic Audit doğrulandı (10 Temmuz 2026).** Bu changelog yalnızca `git log` ile doğrulanabilen gerçek commit geçmişinden üretilmiştir. Repository'de karşılığı bulunmayan hiçbir madde "Completed" olarak yazılmamıştır.

---

## Unreleased

* `docs/08_CHANGELOG.md` — bu dokümanın kendisi, kullanıcı onayı ile tamamlanma aşamasında.

---

## Sprint A

*(3 Haziran 2026 — Production ölçeklenebilirlik ve mimari sağlamlaştırma)*

* **Üretim sağlamlığı planı** — 1000+ site ölçeğine hazırlık için çok fazlı bir plan tanımlandı: kritik düzeltmeler, gelir mimarisi, veritabanı sağlamlaştırma ve gözlemlenebilirlik (observability) iyileştirmeleri (`94cfac6`).
* **10 fazlı üretim hazırlığı mimarisi** — abonelik altyapısı (`Plan`/`Subscription` modelleri), veritabanı bütünlüğü (foreign key ilişkileri), finansal veri sağlamlaştırma (`Decimal` tipine geçiş, atomik ödeme işlemleri), servis katmanı ayrıştırması (`NotificationService`, `QueueService`, `PushService`, `ChatService`), gelişmiş gözlemlenebilirlik ve veri arşivleme işleri implement edildi (`ae35560`, `2486087`).

---

## Sprint B

*(3 Haziran 2026 — Aktivasyon ve operasyonel sağlamlaştırma)*

* **Zamanlanmış arşivleme ve Sentry hata izleme aktivasyonu** — arşivleme zamanlayıcısı (`node-cron` tabanlı scheduler) ve `@sentry/node` hata izleme entegre edildi; 5 kritik `POST` route'una aktif abonelik zorunluluğu (`requireActiveSubscription` middleware) uygulandı (`e98427b`, `73c7c1e`).

---

## Fixed

Repository geçmişinde, yukarıdaki Sprint A/B kapsamı dışında ayrı bir "bug fix" commit'i **bulunamamıştır**. Sprint B'deki abonelik middleware'inin 5 kritik `POST` route'una (aidat, gider, bildirim, kargo, esnaf talebi) eklenmesi, önceki fazda eksik bırakılan bir zorlayıcı kontrolün tamamlanması niteliğindedir; bağımsız bir hata kaydı olarak değil, Sprint B kapsamında listelenmiştir.

---

## Security

* Abonelik durumu kontrolü olmadan erişilebilen 5 kritik `POST` route'una (`payments`, `expenses`, `notifications`, `packages`, `vendors`) `requireActiveSubscription` middleware'i eklendi (`e98427b`).
* Sentry entegrasyonu ile yakalanmamış hata (uncaught exception/unhandled rejection) ve Express 500 hatalarının izlenmesi aktive edildi (`e98427b`).
* Finansal veri hassasiyeti artırıldı: ödeme tutarları `Decimal` tipine taşındı, ödeme oluşturma işlemleri atomik `$transaction` ile korunmaya başlandı (`ae35560`).

---

## Documentation

*(9–10 Temmuz 2026 — Forensic audit ile doğrulanmış resmi dokümantasyon seti)*

* `docs/00_PROJECT_GUIDE.md` — proje vizyonu, misyonu ve iş modeli tanımlandı (`9f3661d`, `08d328d`).
* `docs/01_REPLIT_CONTEXT.md` — proje bağlamı ve ortam notları eklendi (`4d47e20`, `6288d85`).
* `docs/02_ARCHITECTURE.md` — sistem mimarisi ve backend yapısı belgelendi (`6bd06ae`, `93bb161`).
* `docs/03_DATABASE.md` — veritabanı şeması ve tablo ilişkileri kapsamlı biçimde belgelendi (`b6ea5d6`, `857a8bd`).
* Construction/Delivery modüllerinin repository'de bulunmadığı forensic audit ile tespit edilip belgelendi (`1754013`, `2b77690`).
* Forensic audit bulgularına göre önceki dokümantasyon güncellendi (`f35ccc7`, `bfed34b`).
* `docs/04_API.md` — mevcut kod tabanına dayalı kapsamlı API dokümantasyonu eklendi (`2435d7c`, `300d2fc`).
* `docs/05_BUSINESS_RULES.md` — kullanıcı ve site yönetimine ilişkin iş kuralları detaylandırıldı (`99d3dce`, `bcd65aa`).
* `docs/06_SECURITY.md` — mevcut güvenlik implementasyonu ve planlanan iyileştirmeler belgelendi (`9137fb9`, `e997bfb`).
* `README.md` — proje genel tanıtımı, özellik listesi ve teknoloji yığını eklendi (`2788850`, `2a22f5b`).
* Tüm resmi dokümanlar `docs/` klasörüne taşınarak numaralı sıraya göre yeniden adlandırıldı (`0994d95`, `c05c7ba`).

---

## Planned

Aşağıdaki modüller, forensic audit ile repository'de **hiçbir kod, migration veya route karşılığı bulunmadığı** doğrulanmış; bu nedenle Completed değil, Planned olarak listelenmiştir (bkz. `docs/09_FORENSIC_AUDIT.md`):

* Construction Platform
* Delivery Platform
* Noise Platform
* Marketplace
* AI Assistant

---

> Bu changelog yalnızca repository geçmişinden üretilmiştir.
> Forensic Audit sonrasında doğrulanmamış hiçbir geliştirme Completed olarak kabul edilmez.
