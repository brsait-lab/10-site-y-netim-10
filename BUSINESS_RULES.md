# BUSINESS_RULES.md — İş Kuralları Referansı

> **Forensic Audit doğrulandı (09 Temmuz 2026).** Bu doküman yalnızca çalışan kod (`artifacts/api-server/src`) ve doğrulanmış iş akışlarından üretilmiştir. Kodda karşılığı olmayan hiçbir kural burada "mevcut" olarak yazılmaz — bu tür maddeler yalnızca Bölüm 10'da **Planned** olarak listelenir. **Repository tek gerçek kaynaktır.**
> Bu doküman iş analistleri, geliştiriciler ve proje yöneticileri için referanstır.

Son güncelleme: 09 Temmuz 2026
Versiyon: 1.0 — **Taslak, kullanıcı incelemesi bekleniyor**

---

# 1. Genel İş Kuralları

## Multi-Tenant Sistemi
* Platform, her `Site` kaydını bağımsız bir kiracı (tenant) olarak yönetir. Her `User`, tek bir `siteId`'ye bağlıdır (`merchant` rolü hariç — bkz. aşağı).
* İstisna: **`merchant` rolü site-bağımsızdır** — kayıt sırasında `siteId: "global"` ile oluşturulur (`src/routes/auth.ts`). Esnaflar herhangi bir siteye bağlı olmadan platformda tek profil taşır ve talep bazında sitelerle etkileşime girer (bkz. Bölüm 8).

## Site İzolasyonu
* Tüm veri sorguları `siteId` filtresiyle sınırlandırılır; bu, her route dosyasında (`users.ts`, `sites.ts`, `payments.ts`, `expenses.ts`, `notifications.ts`, `packages.ts` vb.) tutarlı biçimde kod-doğrulanmıştır.
* **Admin dahil hiçbir rol, kendi `siteId`'si dışındaki veriye erişemez.** (`GET /users/:id` — "Admin dahil tüm roller yalnızca kendi sitesindeki kullanıcıları görebilir" — kod yorumu ve mantığıyla doğrulanmıştır.)
* `siteId`, hiçbir yazma isteğinde (`POST`/`PATCH`) client body'sinden alınmaz; her zaman JWT token'dan (`req.authUser.siteId`) türetilir. Bu, IDOR ve tenant sızıntısı koruması için temel kuraldır (kod yorumu: "GÜVENLİK: siteId token'dan alınır, body'den değil").

## Kullanıcı Yaşam Döngüsü
* Bir kullanıcı `status` alanı üzerinden şu durumlarda bulunabilir: `pending` → `active` → (`rejected` veya soft-delete).
* `role ∈ {resident, security, merchant, contractor}` join-code ile bir siteye katılır ve `status: "active"` ile başlar (kod: `auth.ts` register akışı, `status: "active"` doğrudan atanır — onay bekleme akışı yalnızca admin'in `PATCH /users/:id/approve|reject` endpoint'i üzerinden manuel tetiklenebilir; register sırasında otomatik `pending` ataması **yoktur**, bu nedenle "pending" durumu şu an yalnızca `login` reddi mantığında kontrol edilen, ama register akışında otomatik üretilmeyen bir durumdur — kanıt: `auth.ts` satır 88-91 `pending`/`rejected` kontrolü var, ama `register`'da hiçbir yerde `status: "pending"` set edilmiyor).
* `admin` rolü yalnızca yeni site oluşturarak (`siteName` ile) kayıt olabilir; bir siteye sonradan "admin olarak katılma" akışı yoktur.
* Kullanıcı silme **her zaman soft-delete**'dir (`deletedAt`). Admin rolü silinemez — önce `transfer-admin` ile devredilmelidir.

---

# 2. Roller

## Admin
* **Yetkiler:** Kendi sitesindeki tüm kullanıcıları görüntüleme/güncelleme/silme (kendisi hariç); aidat/gider oluşturma, iptal etme, onaylama/reddetme, manuel tahsilat girme; site ayarlarını (banka bilgileri dahil) güncelleme; bildirim gönderme (kısıtsız tip); admin devri başlatma; audit log ve ödeme istatistiklerini görüntüleme.
* **Kısıtlamalar:** Yalnızca kendi `siteId`'sine ait veriye erişebilir; kendi hesabını silemez; kendine admin devri yapamaz.
* **Sorumluluklar:** Site içi finansal ve idari süreçlerin bütünlüğünden sorumludur; her kritik işlem audit log'a yazılır.

## Resident
* **Yetkiler:** Kendi profilini güncelleme; kendi aidat/ödeme kayıtlarını görüntüleme ve dekont yükleyerek ödeme bildirme; sohbet başlatma/katılma; kargo/esnaf/genel/gürültü bildirimi gönderme (kısıtlı tip seti); esnaf talebi oluşturma; KVKK rızası verme.
* **Kısıtlamalar:** Yalnızca kendi profilini düzenleyebilir; bildirim gönderirken yalnızca `noise`, `package`, `general` tipleri kullanılabilir; `noise` tipinde aynı hedef kişiye günde 1 bildirimle sınırlıdır; `package` bildirimi yalnızca güvenlik rolüne gönderilebilir; ödeme/gider onaylayamaz, iptal edemez, başka kullanıcı silemez.
* **Sorumluluklar:** Kendi aidat yükümlülüğünü zamanında yerine getirmek; dekont yükleme sürecinde doğru bilgi sağlamak.

## Security
* **Yetkiler:** Kargo kaydı oluşturma ve durum güncelleme (teslim edildi işaretleme); operasyonel tipte bildirim gönderme (`parking, elevator, security_info, cargo_density`); sohbete katılma/başlatma; genel kullanıcı listesini görüntüleme.
* **Kısıtlamalar:** Aidat/gider modülüne erişimi tamamen engellidir (`blockRoles`/`blockSecurity` ile kod seviyesinde kapatılmıştır — `GET/POST /payments`, `/user-payments`, `/expenses`, `/upload/presigned-url` dahil); esnafa (`merchant`) bildirim gönderemez; paket/vendor-request durumunu güncelleyemez (yalnızca admin/contractor/merchant güncelleyebilir).
* **Sorumluluklar:** Kargo ve ziyaretçi/güvenlik akışlarının operasyonel takibi.

## Merchant
* **Yetkiler:** Kendi esnaf profilini oluşturma/güncelleme (kullanıcı başına yalnızca 1 profil); kendisine atanan esnaf taleplerini görüntüleme ve durumunu güncelleme; katılımcı olduğu sohbetlerde mesajlaşma; kendi aidat/ödeme kayıtlarını görüntüleme ve ödeme.
* **Kısıtlamalar:** `siteId: "global"` olduğu için site-bazlı kullanıcı listeleme (`GET /users`) endpoint'ine erişemez; sohbet başlatamaz (`POST /chats` engellidir); bildirim gönderemez (`POST /notifications` tamamen engellidir — `blockRoles("merchant")`); vendor-request oluşturamaz ama kendisine atananları güncelleyebilir; yalnızca kendi vendor profilini düzenleyebilir.
* **Sorumluluklar:** Esnaf hizmet/ürün bilgisinin güncel tutulması; kendisine atanan talepleri zamanında yönetmek.

## Contractor
* **Yetkiler (kod-doğrulanmış):** Genel middleware seviyesinde çoğu `blockRoles` listesinde adı geçmediği için — kullanıcı listeleme, aidat/gider görüntüleme, bildirim gönderme, sohbet, kargo, esnaf talebi işlemleri gibi resident'a benzer geniş bir erişime sahiptir.
* **Kısıtlamalar / Önemli Uyarı (Forensic Audit doğrulandı):** **Contractor rolüne özgü hiçbir iş kuralı veya veri modeli implement edilmemiştir.** PROJECT_GUIDE.md ve REPLIT_CONTEXT.md'de tanımlanan "yalnızca kendi projesine ait inşaat/teslim verilerini görür ve günceller" kuralı **kodda mevcut değildir** — çünkü bu kuralın dayandığı `ConstructionUpdate`, `ConstructionMilestone`, `DeliveryFile` modelleri hiç oluşturulmamıştır (bkz. FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md). Contractor bugün fiilen resident ile aynı geniş erişime sahiptir; proje-bazlı kısıtlama **Planned**'dır.
* **Sorumluluklar:** Şu anda tanımlı özel bir sorumluluk yoktur; hedeflenen sorumluluklar (ilerleme paylaşımı, milestone yönetimi, teslim süreci) Bölüm 10'da Planned olarak listelenmiştir.

---

# 3. Site Yaşam Döngüsü

`Site.phase` alanı şemada tanımlıdır ve dört değeri kavramsal olarak taşıyabilir: `sales → construction → delivery → living`.

* **living (Yaşam): Mevcut ve tamamlanmıştır.** Aidat, gider, duyuru, kargo, esnaf, sohbet modülleri bu faz için tam olarak çalışır durumdadır ve kod tabanında doğrulanmıştır.
* **sales (Satış), construction (İnşaat), delivery (Teslim): Yalnızca Planned.** `Site.phase` alanı bu değerleri veri seviyesinde taşıyabilir ancak bu fazlara özgü **hiçbir iş akışı, route veya veri modeli implement edilmemiştir**. Bir site bu fazlardan birine sahip olsa bile, sistemde faza özgü davranış (ilerleme paylaşımı, teslim süreci, satış takibi) üretilmez — bu fazlar şu an yalnızca etiket düzeyindedir.
* Faz geçiş kuralı (tek yönlülük, `living`'den geri dönülemez) PROJECT_GUIDE.md'de belgeli bir **hedef kuraldır**; bu kuralın kod seviyesinde bir transition guard/validasyon olarak implement edildiğine dair kanıt bulunamamıştır — bu nedenle bu kural da **Planned** olarak işaretlenir.

---

# 4. Kullanıcı Kuralları

## Kayıt
* `POST /api/auth/register` — rol bazlı 3 akış:
  * `admin`: yeni `Site` oluşturur, benzersiz `joinCode` üretilir (30 deneme + timestamp fallback), site adı tekilliği kontrol edilir.
  * `merchant`: `siteId: "global"`, esnaf profil bilgileriyle (iş adı, kategori, konum vb.) doğrudan oluşturulur.
  * Diğer roller (`resident`, `security`, `contractor`): geçerli bir `joinCode` zorunludur; `resident` için sitenin `settlementType`'ına göre (`villa`/`plaza`/`is_merkezi`/diğer) birim numarası alanı zorunlu kılınır.
* E-posta tekilliği kontrol edilir; mevcutsa kayıt reddedilir (`success: false`, HTTP 200).
* Şifre `bcrypt` ile 10 round'da hashlenir.

## Giriş
* `POST /api/auth/login` — e-posta + şifre + **rol** üçlüsü ile giriş yapılır; rol uyuşmazlığında da giriş reddedilir (`401`).
* Giriş engelleyen durumlar: hesap soft-delete edilmiş (`deletedAt`), `status === "pending"`, `status === "rejected"`.
* Rate limit: 5 istek/dakika (IP bazlı).

## Oturum
* JWT, 30 gün geçerlidir ve `sessionVersion` alanı taşır.
* Her authenticated istekte, token'daki `sessionVersion` veritabanındaki güncel değerle karşılaştırılır; uyuşmazsa oturum geçersiz sayılır (`401`, "Oturum sonlandırıldı").
* `sessionVersion`, yalnızca admin devri (`transfer-admin`) sırasında eski admin için artırılır — bu, tek bildiği kod-doğrulanmış "zorla çıkış" mekanizmasıdır.

## Yetki
* Rol bazlı erişim, `requireAuth` (kimlik doğrulama) + `blockRoles`/`requireRole` (rol kısıtlaması) + route-içi manuel `siteId`/`userId` kontrolleriyle üç katmanlı uygulanır.
* Bir kullanıcı, kendi rolüne izin verilmeyen hiçbir endpoint'i çağıramaz; izin verilse dahi, hedef kayıt kendi sitesine/kendisine ait değilse `403` alır.

## Hesap Durumu
* `status` değerleri kod içinde görülen: `active`, `pending`, `rejected`.
* Admin, `PATCH /users/:id/approve` veya `/reject` ile bir kullanıcının durumunu değiştirebilir.
* **Not:** Register akışı hiçbir rolü otomatik olarak `pending` yapmaz (tüm roller `status: "active"` ile oluşturulur). Bu nedenle onay/red endpoint'leri kodda mevcut olsa da, bunları tetikleyecek otomatik bir "bekleyen kayıt" akışı doğrulanamamıştır — bu tutarsızlık olduğu gibi belgelenmiştir, varsayımla tamamlanmamıştır.

---

# 5. Aidat Kuralları

## Oluşturma
* Yalnızca admin, `POST /api/payments` ile aidat/gider kalemi oluşturabilir; `requireActiveSubscription()` middleware'i pasif abonelikte isteği `402` ile reddeder.
* `type ∈ {aidat, extra_expense, gider}` **unit-bazlı**dır: hedef kullanıcı yerine `unitKey` (blok/kule + daire no, veya `villa-<no>`) üzerinden tekilleştirilir — aynı fiziksel birime birden fazla sakin bağlı olsa da tek `UserPayment` kaydı oluşur.
* Diğer tipler **kullanıcı-bazlı**dır: her hedef kullanıcı için ayrı `UserPayment` kaydı oluşturulur.
* Hedefleme: `targetUserIds` verilmişse önce onlar, yoksa `targetBlocks`, o da yoksa siteye ait tüm `resident` rolündeki aktif kullanıcılar hedeflenir.
* **Dönem çakışma kuralı:** unit-bazlı bir tip için aynı `period` (yıl-ay) içinde ikinci bir ödeme kalemi oluşturulamaz — `409 Conflict` döner.
* Oluşturma işlemi (Payment + UserPayment'lar + AuditLog) **tek bir atomik transaction** içinde yapılır.

## Görüntüleme
* Admin, resident ve contractor `GET /payments`/`GET /user-payments` çağırabilir; merchant ve security bu iki endpoint'ten tamamen engellidir.
* Resident, `GET /user-payments`'ta yalnızca kendi `userId`'sine veya kendi `unitKey`'ine ait kayıtları görür (diğer sakinlerin kayıtlarını göremez).
* Admin, `GET /user-payments/stats` ile toplam/ödendi/bekliyor/onay bekliyor/reddedildi/iptal sayıları ve ödenme oranını görebilir.

## Ödeme
* Resident, `PATCH /user-payments/:id/pay` veya `/upload-receipt` ile dekont yükler → durum `pending_approval`'a geçer. **Dekont (`receiptUrl`) zorunludur**, resident dekontsuz doğrudan "ödendi" işaretleyemez.
* Admin, aynı endpoint'i (`/pay`) veya `/manual-pay`'i kullanarak doğrudan `paid` durumuna geçirebilir (nakit/manuel tahsilat, elden teslim gibi durumlar için).
* Zaten `paid` veya `cancelled` olan bir kayıt üzerinde tekrar ödeme işlemi yapılamaz (`400`).
* Admin onayı: `PATCH /user-payments/:id/approve` (→ `paid`) veya `/reject` (→ `rejected`) — yalnızca `pending_approval` durumundaki kayıtlar için geçerlidir.

## İptal
* Admin, `DELETE /api/payments/:id` ile bir ödeme kalemini **soft-cancel** eder (`cancelledAt` set edilir, gerçek silme yoktur).
* İptal, o kaleme bağlı tüm `pending` durumundaki `UserPayment` kayıtlarını da otomatik olarak `cancelled` yapar (zaten `paid` olanlar etkilenmez).
* Zaten iptal edilmiş bir kalem tekrar iptal edilemez (`400`).
* Her oluşturma/ödeme/onay/red/iptal işlemi `PaymentAuditLog`'a yazılır (kim, ne zaman, ne yaptı, not).

---

# 6. Bildirim Kuralları

Pipeline: **Route → `NotificationService` → DB kaydı + `QueueService` → `PushService`.**

## Kim Gönderebilir?
* `POST /api/notifications` — admin, resident, security, contractor gönderebilir; **merchant tamamen engellidir**.
* `requireActiveSubscription()` uygulanır — pasif abonelikte `402`.
* Rate limit: 20 istek/dakika.

## Tip Bazlı Kısıtlamalar
* **Resident:** yalnızca `noise`, `package`, `general` tipleri gönderebilir.
  * `noise`: aynı hedef kullanıcıya günde yalnızca 1 bildirim (aşımda `429`).
  * `package`: yalnızca güvenlik rolü hedeflenebilir.
* **Security:** yalnızca operasyonel tipler (`parking`, `elevator`, `security_info`, `cargo_density`); merchant'a bildirim gönderemez.
* **Admin, contractor:** kod seviyesinde tip kısıtlaması yoktur.

## Kim Görebilir?
* `GET /api/notifications` — admin, resident, security, contractor görebilir; merchant engellidir.
* Görüntüleme site-bazlıdır (`siteId` filtreli).

## Okundu Bilgisi
* `PATCH /api/notifications/:id/read` ile bir kullanıcı bildirimi okundu olarak işaretler (`NotificationRead` kaydı).
* Bildirim listesi dönerken her bildirim için `readBy: userId[]` alanı doldurulur.

## Push Altyapısı
* **Kısmen implement edilmiştir (Tamamlandı).** `NotificationService.send()` → `QueueService` job kuyruğuna ekler → `QueueService`, `PushService.sendToTargets()`'ı çağırır. Bu pipeline PHASE 11 kapsamında aktive edilmiştir ve gerçek route'lara bağlıdır (bkz. ROADMAP.md Sprint B).
* **Planned olan kısım:** `QueueService`'in kalıcı/dağıtık bir kuyruk (Redis/BullMQ) üzerine taşınması ve kullanıcı bazlı push tercihleri (susturma/kategori filtresi) — bkz. ROADMAP.md Sprint 7.

---

# 7. Sohbet Kuralları

## Kim Kiminle Konuşabilir?
* Sohbetler `Chat` + `ChatParticipant` modelleriyle yönetilir; bir kullanıcı yalnızca katılımcı olarak eklendiği sohbetleri görebilir/mesaj gönderebilir.
* `POST /api/chats` ile yeni sohbet açan kullanıcı otomatik katılımcı olur; `participantIds` listesiyle ek katılımcılar eklenir.
* Kapalı (`status: "closed"`) bir sohbete mesaj gönderilemez.

## Tenant İzolasyonu
* Sohbetler `siteId` ile ilişkilendirilir; `GET /chats` yalnızca kullanıcının kendi sitesine ait ve kendisinin katılımcı olduğu sohbetleri döner.
* Sohbet silme, gerçek silme değildir — yalnızca isteği yapan kullanıcı için `deletedFor` dizisine eklenerek gizlenir (diğer katılımcılar sohbeti görmeye devam eder).
* Kapatma (`close`) yalnızca sohbeti oluşturan kişi veya admin tarafından yapılabilir.

## Merchant Kuralları
* **Merchant sohbet başlatamaz** (`POST /chats` → `blockRoles("merchant")`).
* Merchant, yalnızca kendisinin katılımcı olarak eklendiği (davet edildiği) sohbetlerde mesajlaşabilir.
* Mesaj içeriği, gönderen rolünden bağımsız olarak `maskSensitiveInfo()` ile otomatik maskelenir: telefon numaraları, e-posta adresleri, IBAN'lar `***...***` formatında gizlenir — KVKK/veri sızıntısı önleme amacıyla.

---

# 8. Esnaf Kuralları

## Görünürlük
* `GET /api/vendor-categories` herkese açıktır (auth gerektirmez).
* `GET /api/vendors` — merchant kendi profilini görür; diğer roller yalnızca `status: "active"` olan esnafları site bağımsız (global) bir listede görür.

## Onay
* Esnaf profili oluşturma (`POST /vendors`) onay gerektirmeden doğrudan `status: "active"` ile oluşturulur — **manuel bir admin onay adımı kodda yoktur.**
* `status` alanı `PATCH /vendors/:id` ile profil sahibi tarafından değiştirilebilir (örn. pasif hale getirme) — ayrı bir admin onay endpoint'i bulunmamaktadır.

## Kısıtlamalar
* Bir kullanıcı (`userId`) için yalnızca **1 esnaf profili** oluşturulabilir (`POST /vendors` ikinci denemede `400`).
* Bir esnaf profilini yalnızca sahibi (`vendor.userId === authUser.userId`) güncelleyebilir.
* Esnaf talepleri (`VendorRequest`): resident/security/admin/contractor oluşturabilir; merchant oluşturamaz ama kendisine atanan talebin durumunu güncelleyebilir (`PATCH /vendor-requests/:id/status` — resident, security engellidir).
* Talep, `vendorId` verilerek doğrudan bir esnafa atanabilir (`status: "assigned"`) veya atanmadan (`status: "pending"`) oluşturulabilir.

---

# 9. Güvenlik Kuralları

## JWT
* `jsonwebtoken` ile imzalanır, `JWT_SECRET` ortam değişkeni kullanılır (production'da zorunlu, aksi halde başlangıçta hata verir).
* Payload: `userId, role, siteId, email, sessionVersion`. Geçerlilik: 30 gün.

## Session
* Her istekte `sessionVersion` DB karşılaştırması yapılır — token çalınsa/sızsa dahi, admin devri gibi bir olayla eski token anında geçersiz kılınabilir.
* Soft-delete edilmiş bir hesabın token'ı da anında geçersiz sayılır (`requireAuth` kontrolü).

## Soft Delete
* `User.deletedAt`, `Payment.cancelledAt`, `UserPayment` (`status: cancelled`), `Expense.cancelledAt`, `Site.deletedAt` — hiçbir kritik kayıt kalıcı olarak silinmez. Bu, denetim ve geri dönüş için sistem genelinde tutarlı bir kuraldır.

## Audit Log
* `PaymentAuditLog` modeli hem finansal işlemleri (`payment_created`, `paid`, `payment_approved`, `payment_rejected`, `payment_cancelled`, `cash_collected`, `manual_collected`, `receipt_uploaded`) hem de finans-dışı kritik işlemleri (`user_deleted`, `admin_transfer`, `expense_created`, `expense_cancelled`, `package_received`, `package_delivered`, `notification_sent`, `vendor_request_created`, `vendor_request_updated`) kaydeder — alan adı "Payment" olsa da, kod genel amaçlı bir audit log olarak kullanılmaktadır.
* Her audit kaydı: `siteId, action, performedBy, performedByName, note?, createdAt`.

## KVKK
* Kullanıcı rızası `User.consentGiven/consentAt/consentVersion` alanlarıyla takip edilir; `POST /users/:id/kvkk-consent` yalnızca kendi hesabı için çağrılabilir.
* Mesajlarda otomatik hassas veri maskeleme (telefon/e-posta/IBAN) uygulanır (bkz. Bölüm 7).
* IBAN, veritabanında şifreli saklanır (`encryptIban`/`decryptIban`, `src/lib/ibanCrypto.ts`) ve yalnızca yetkili rol/site eşleşmesinde şifresi çözülerek döndürülür.
* Hata loglarında (`pino`) yalnızca `userId/siteId/role/requestId` gibi tanımlayıcılar tutulur; `stack` yalnızca development ortamında loglanır, response'a hiçbir zaman dahil edilmez.
* **Not (Forensic Audit doğrulandı):** Anonim gürültü bildirimi (`NoiseComplaint` kalıcı modeli, gönderen kimliğinin DB seviyesinde bile gizlenmesi) implement edilmemiştir — bugünkü `type: "noise"` bildirimi normal `Notification` modelini kullanır ve `fromUserId` alanı doldurulur (yani gönderen anonim değildir). Gerçek anonimlik Planned'dır (bkz. Bölüm 10).

---

# 10. Planned Business Rules

Aşağıdaki maddeler kodda **implement edilmemiştir** ve yalnızca planlama amaçlı, FORENSIC_AUDIT_CONSTRUCTION_DELIVERY.md ve ROADMAP.md ile uyumlu şekilde belgelenmiştir:

* **Construction (İnşaat):** Müteahhit ilerleme paylaşımı, milestone yönetimi, "yalnızca kendi projesi" erişim kısıtlaması. Veri modelleri (`ConstructionUpdate`, `ConstructionMilestone`) mevcut değildir. *(Planned — bkz. ROADMAP.md Sprint 2–3)*
* **Delivery (Teslim):** Dijital teslim süreci, teslim dosyası paylaşımı, sözleşme/garanti takibi. Veri modeli (`DeliveryFile`) mevcut değildir. *(Planned — bkz. ROADMAP.md Sprint 4–5)*
* **Noise Platform (Anonim Gürültü Bildirimi):** Gönderen kimliğinin DB seviyesinde dahi gizlendiği, kalıcı ve tamamen anonim bir bildirim modeli (`NoiseComplaint`). Bugünkü `type: "noise"` bildirimi bu kuralı karşılamaz (gönderen kimliği DB'de görünür durumda). *(Planned — bkz. ROADMAP.md Sprint 1)*
* **Marketplace (Ortak Pazar):** Esnaf-sakin eşleştirmesinin komisyon/işlem bazlı bir pazar yerine dönüştürülmesi; mevcut `Vendor`/`VendorRequest` yapısının üzerine inşa edilecek yeni iş kuralları henüz tanımlı/implement değildir. *(Planned — bkz. ROADMAP.md Sprint 6)*
* **AI destekli özellikler:** Akıllı bildirim önceliklendirme, inşaat ilerleme tahmini, sakin taleplerinin otomatik sınıflandırılması. Kodda hiçbir AI/ML entegrasyonu veya ilgili iş kuralı bulunmamaktadır. *(Planned — hedef sprint belirlenmedi)*

**Kural:** Bu bölümdeki hiçbir madde "aktif iş kuralı" olarak sayılmaz. Bir madde gerçek kodla (route + veri modeli + validasyon) doğrulandığında bu bölümden çıkarılıp ilgili sayısal bölüme (1–9) taşınır ve kanıt eklenir.
