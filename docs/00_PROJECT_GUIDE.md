# PROJECT_GUIDE.md — Site Yönetim Sistemi Anayasası

> **Bu doküman canlı bir dokümandır.**
> Her sprint sonunda güncellenir. Büyük mimari kararlar ve iş kuralları **yalnızca bu dokümana işlendiğinde resmî kabul edilir.**
> Kod ile bu doküman çelişirse, önce bu dokümanın güncel olup olmadığı kontrol edilir; karar bu dokümanda yazılı olandır.

> **Forensic Audit doğrulandı (09 Temmuz 2026).** `FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md` raporu, Construction/Delivery/Noise modüllerinin repository'de henüz implement edilmediğini kesin kanıtla doğrulamıştır. Bu doküman, bu bulguya göre güncellenmiştir. **Repository, tek gerçek kaynak (Source of Truth) kabul edilir** — kodda karşılığı olmayan hiçbir modül bu dokümanda "tamamlandı" veya "mevcut" olarak yazılamaz.

Son güncelleme: 09 Temmuz 2026
Versiyon: 1.1

---

## 1. Vizyon

Türkiye'deki her sitenin (konut projesinin) satıştan başlayıp yaşam alanına dönüşene kadar geçirdiği tüm süreci — inşaat, teslim, yönetim, sosyal yaşam — **tek bir dijital platformda** birleştirmek.

Site Yönetim Sistemi, sadece bir "aidat takip uygulaması" değil; bir sitenin doğduğu andan (satış) itibaren büyüyen, gelişen ve o sitede yaşayan herkesi (yönetici, sakin, güvenlik, esnaf, müteahhit) aynı ekosistemde buluşturan bir **yaşam platformu** olmayı hedefler.

Uzun vadede: Türkiye'nin en büyük çok kiracılı (multi-tenant) site yönetim ve yaşam platformu olmak.

---

## 2. Misyon

* Site yönetimini şeffaf, izlenebilir ve dijital hale getirmek.
* İnşaat ve teslim süreçlerini alıcılar için görünür kılmak (güven inşa etmek).
* Site sakinlerinin günlük hayatını kolaylaştıran araçlar sunmak (duyuru, kargo, esnaf, sohbet, gürültü bildirimi).
* Yöneticilere ve müteahhitlere operasyonel yükü azaltan, veriye dayalı karar almalarını sağlayan araçlar sunmak.
* Tüm bunları KVKK'ya tam uyumlu, güvenli ve ölçeklenebilir bir mimari üzerinde inşa etmek.

---

## 3. Hedef Kullanıcı Kitlesi

| Segment | Tanım | İhtiyaç |
|---|---|---|
| **Site Yönetimi / Yöneticiler** | Apartman/site yöneticileri, yönetim şirketleri | Aidat takibi, duyuru, gider yönetimi, denetlenebilirlik |
| **Sakinler (Resident)** | Sitede yaşayan/mülk sahibi bireyler | Aidat ödeme, duyuru takibi, kargo bildirimi, gürültü bildirimi, sohbet |
| **Müteahhitler (Contractor)** | İnşaat sürecini yürüten firmalar | İnşaat ilerleme paylaşımı, milestone yönetimi, şeffaflık |
| **Esnaf (Merchant)** | Site içi/çevresi hizmet sağlayıcılar | Görünürlük, sipariş/talep alma |
| **Güvenlik (Security)** | Site güvenlik personeli | Kargo/ziyaretçi takibi, bildirim yönetimi |

Birincil hedef pazar: Türkiye'deki orta-büyük ölçekli siteler (200+ bağımsız bölüm) ve bu siteleri inşa eden müteahhit firmalar.

---

## 4. Rakiplerden Farkımız

Mevcut pazarda (örn. **Apsiyon** ve benzeri site yönetim yazılımları) genel eksiklik: bu platformlar yalnızca **"living" (yaşam)** fazına odaklanır — site zaten teslim edilmiş, insanlar oturuyor, sadece aidat/duyuru takibi yapılıyor.

Bizim farkımız:

1. **Tam yaşam döngüsü kapsamı** — Sales → Construction → Delivery → Living. Rakipler sadece son fazı (Living) kapsar, biz satıştan itibaren başlıyoruz.
2. **Müteahhit dahil ekosistem** — İnşaat sürecinin şeffaf paylaşımı rakiplerde yok denecek kadar az; bizde birinci sınıf vatandaş (contractor rolü, dashboard, milestone sistemi).
3. **Anonim gürültü bildirimi gibi sosyal-yaşam odaklı modüller** — komşuluk ilişkilerini iyileştiren, KVKK uyumlu, günlük yaşamı kolaylaştıran özellikler.
4. **Mobile-first, modern mimari** — Expo/React Native tabanlı, hızlı iterasyon yapılabilen bir teknoloji yığını; rakiplerin çoğu eski web tabanlı sistemler.
5. **Ortak pazar (marketplace) vizyonu** — esnaf ve sakinleri buluşturan, ileride gelir modeline dönüşecek bir katman (bkz. Bölüm 6 ve 11).

---

## 5. Ürün Yaşam Döngüsü

Her site (`Site.phase`) dört fazdan geçer:

```
sales → construction → delivery → living
```

* **sales (Satış):** Proje henüz satışta, birimler alıcı buluyor.
* **construction (İnşaat):** İnşaat süreci başladı; müteahhit ilerleme paylaşacak *(veri modeli — ConstructionUpdate, ConstructionMilestone — **Planned**, bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md ve ROADMAP.md)*.
* **delivery (Teslim):** Birimler tamamlandı, teslim süreci başlayacak *(veri modeli — DeliveryFile — **Planned**, bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md ve ROADMAP.md)*.
* **living (Yaşam):** Site aktif olarak yaşanıyor; aidat, duyuru, kargo, esnaf, sohbet modülleri devrede (tamamlandı).

**Kural: Faz geçişleri tek yönlüdür, geri dönüş yoktur.** Bir site `living` fazına geçtikten sonra `construction` fazına döndürülemez. Bu kural sistemin veri bütünlüğü ve iş mantığı için kritiktir; her faz geçişi audit log'a işlenir.

**Not (Forensic Audit doğrulandı):** `Site.phase` alanı ve faz kavramının kendisi kodda mevcuttur. Ancak `construction` ve `delivery` fazlarına özgü veri modelleri henüz implement edilmemiştir — bu fazlardaki siteler şu an yalnızca faz etiketini taşır, faza özgü içerik (ilerleme güncellemesi, milestone, teslim dosyası) üretilemez.

---

## 6. İş Modeli

Platformun gelir modeli üç bacaklıdır:

1. **SaaS Aboneliği** — Site yönetimlerinden/müteahhitlerden alınan aylık/yıllık abonelik ücreti (Plan/Subscription modeli üzerinden yönetilir; `trialing`, `active`, `past_due`, `suspended`, `cancelled` durumları desteklenir).
2. **Reklam** — Platform içinde (özellikle esnaf modülü ve duyuru alanlarında) hedefli, site-bazlı reklam gösterimi.
3. **Ortak Pazar (Marketplace)** — Esnaf ve sakinleri buluşturan bir pazar yeri; işlem/komisyon bazlı gelir potansiyeli (bkz. Sprint 4 — Ortak Pazar, gelecek vizyonu).

Abonelik durumu, kritik yazma işlemlerini (ödeme, gider, duyuru, paket, esnaf talebi) doğrudan etkiler: `past_due`/`suspended`/`cancelled` durumundaki bir site salt-okunur moda geçer (402 Payment Required).

---

## 7. Roller ve Yetkileri

| Rol | Yetki Alanı |
|---|---|
| **admin** | Sitedeki her şeyi görebilir ve yönetebilir. Tam yetki. |
| **resident** | Yalnızca **yayınlanmış** içerikleri görür (duyuru, inşaat/teslim güncellemeleri). Kendi aidat/ödeme bilgilerine erişir. |
| **security** | Kargo ve ziyaretçi/güvenlik akışlarını yönetir. |
| **merchant** | Esnaf modülü üzerinden kendi hizmet/ürün görünürlüğünü yönetir. |
| **contractor** | Yalnızca **kendi projesine** ait inşaat/teslim verilerini görür ve günceller *(inşaat/teslim veri modeli — Planned, bkz. Bölüm 5)*. Başka projelere erişimi yoktur. |

**Mimari ilke:** Multi-tenant yapı ve site izolasyonu her koşulda korunur. Bir kullanıcı, yetkisi olmayan hiçbir siteye veya role ait veriye erişemez (IDOR koruması zorunludur).

---

## 8. KVKK ve Güvenlik İlkeleri

* Kişisel veriler yalnızca amacına uygun ve gerekli ölçüde işlenir.
* **Gürültü bildirimi tamamen anonim olacak şekilde tasarlanacaktır** *(Planned — henüz implement edilmedi, bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md)*: gönderen kimliği sistem içinde dahi görünmeyecek, günde 1 bildirim ile sınırlı olacaktır. Bu kural, modül geliştirilmeye başlandığı andan itibaren zorunludur.
* Her kritik işlem **Audit Log**'a yazılır (kim, ne zaman, ne yaptı).
* Veri silme işlemleri **Soft Delete** ile yapılır; kalıcı silme yoktur (geri dönüş ve denetim için).
* IDOR (Insecure Direct Object Reference) açıklarına karşı her endpoint site/kullanıcı bazlı yetki kontrolünden geçer.
* Hassas veriler (IBAN, ödeme bilgisi vb.) şifreli saklanır.
* Hata izleme (Sentry) ve loglama (Pino) sistemlerinde kişisel veri sızıntısı önlenir; loglar yalnızca userId/siteId/role gibi tanımlayıcıları içerir, hassas alan içermez.

---

## 9. Kod Geliştirme Kuralları

* `any` tipi kullanılmaz — TypeScript strict modda geliştirme yapılır.
* `node_modules` doğrudan değiştirilmez.
* Ortak component'ler kullanılır, tekrar kod yazılmaz (Timeline, ProgressCard, PhaseBadge, EmptyState, ErrorState, SectionHeader gibi paylaşılan UI parçaları).
* Memory leak'e yol açacak yapılar (kapanmayan subscription, interval, listener) oluşturulmaz.
* Socket.IO event'lerinde mutlaka `unsubscribe`/cleanup yapılır.
* Her yeni özellik, Multi-Tenant izolasyonunu ve rol bazlı erişim kurallarını bozmayacak şekilde tasarlanır.
* API katmanı OpenAPI + Orval codegen ile üretilir; elle yazılmış, spesifikasyonla senkron olmayan API client kodu tutulmaz.

---

## 10. UI/UX Standartları

* **Ana renk:** `#2E7D32`
* **Stil:** Minimal, Premium, Modern, Mobile First.
* Tasarım her zaman önce mobil deneyim düşünülerek yapılır (Expo/React Native birincil platform, Expo Web ikincil).
* Her yeni ekran, mevcut ortak component kütüphanesinden faydalanmalı; tutarsız/parçalı bir görsel dil oluşturulmamalı.
* Rol bazlı arayüz farklılaştırması (ör. contractor dashboard vs. resident ana ekranı) net ve amaca yönelik olmalı.

---

## 11. Sprint Geliştirme Prensipleri

* Geliştirme küçük, tamamlanabilir sprint'ler halinde ilerler (bkz. Sprint 0, 1, 2-A, 2-B...).
* Her sprint'in net bir hedefi ve teslim edilebilir çıktısı olur.
* Bir sprint tamamlandığında hem **kod** hem de **dokümantasyon** güncellenir — biri diğerinden geride kalamaz.
* Yeni bir sprint'e başlamadan önce PROJECT_GUIDE.md ve ilgili dokümanlar (ROADMAP.md, BUSINESS_RULES.md vb.) gözden geçirilir.
* Tamamlanan sprint'lerin özeti REPLIT_CONTEXT.md'de güncel tutulur.

---

## 12. Gelecek Vizyonu

> **Forensic Audit doğrulandı:** Aşağıdaki maddelerden Construction/Delivery/Noise ile ilgili olanlar **Planned** statüsündedir; "derinleştirme/genişletme" ifadeleri, önce sıfırdan geliştirme anlamına gelir (mevcut bir temel yoktur). Hedef sprint'ler için bkz. `ROADMAP.md`.

* **AI destekli özellikler** — akıllı bildirim önceliklendirme, inşaat ilerleme tahmini, sakin taleplerinin otomatik sınıflandırılması. *(Planned)*
* **Akıllı Site (Smart Site)** — IoT entegrasyonları ile fiziksel site altyapısının (giriş sistemleri, enerji, güvenlik) dijital platforma bağlanması. *(Planned)*
* **Ortak Pazar (Marketplace)** — esnaf ve sakinleri buluşturan, komisyon bazlı gelir üreten bir pazar yeri. *(Planned — bkz. ROADMAP.md)*
* **İnşaat Yönetimi Modülü (Construction Platform)** — müteahhitler için ilerleme paylaşımı, milestone yönetimi ve proje yönetim araçları (bütçe takibi, tedarikçi yönetimi, zaman çizelgesi). *(Planned — sıfırdan geliştirilecek, bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md ve ROADMAP.md)*
* **Teslim Deneyimi (Delivery Platform)** — dijital teslim sürecinin (DeliveryFile, sözleşme, garanti takibi, destek talepleri) sıfırdan geliştirilmesi. *(Planned — bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md ve ROADMAP.md)*
* **Gürültü Bildirimi Modülü (Noise Platform)** — anonim, KVKK uyumlu gürültü bildirim sistemi. *(Planned — bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md ve ROADMAP.md)*
* Uzun vadede: Türkiye'den başlayıp bölgesel pazarlara açılabilecek, çok dilli ve çok kiracılı bir SaaS platformu.

---

## 13. Dokümantasyon Hattı — Doküman Haritası

Bu doküman, proje dokümantasyon ailesinin anayasasıdır. Aşağıdaki dokümanlarla birlikte okunmalı ve tutarlı tutulmalıdır:

| Doküman | Amaç |
|---|---|
| `REPLIT_CONTEXT.md` | Yeni bir AI/geliştirici oturumunda ilk okunacak, hızlı bağlam dosyası |
| `PROJECT_GUIDE.md` | **(bu doküman)** — projenin anayasası: vizyon, misyon, iş kuralları, kararlar |
| `ARCHITECTURE.md` | Sistem mimarisi, servis katmanları, teknik tasarım kararları |
| `ROADMAP.md` | Sprint bazlı yol haritası, gelecek planları |
| `DATABASE.md` | Veri modeli, şema, ilişkiler |
| `API.md` | API endpoint envanteri, sözleşmeler |
| `BUSINESS_RULES.md` | Detaylı iş kuralları (faz geçişleri, abonelik kuralları, rol yetkileri vb.) |
| `SECURITY.md` | Güvenlik ilkeleri, tehdit modeli, KVKK uyumluluğu detayları |
| `CHANGELOG.md` | Sprint bazlı değişiklik geçmişi |

**Kural:** Her sprint tamamlandığında hem kod hem de ilgili doküman(lar) güncellenir. Güncellenmemiş bir doküman, güncel kabul edilmez.
