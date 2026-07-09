# Site Yönetim Sistemi - REPLIT_CONTEXT

## Proje Özeti

Bu proje çok kiracılı (multi-tenant) bir Site Yönetim Platformudur.

Amaç:

* Site yönetimi
* Aidat yönetimi
* Duyuru sistemi
* Kargo yönetimi
* Esnaf yönetimi
* Sohbet sistemi
* Gürültü bildirimi
* İnşaat süreci yönetimi
* Teslim süreci yönetimi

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
* Redis
* Socket.IO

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

---

# Tamamlanan Sprintler

## Sprint 0

Tamamlandı

* contractor rolü
* construction route kayıtları
* delivery route kayıtları
* phase sistemi
* güvenlik düzeltmeleri
* IDOR korumaları

---

## Sprint 1

Tamamlandı

* ConstructionUpdate
* ConstructionMilestone
* DeliveryFile
* Audit Log
* Soft Delete
* Timeline altyapısı
* Socket.IO olayları
* Push Notification altyapısı
* Media altyapısı

---

## Sprint 2-A

Tamamlandı

* API wrapper katmanı
* Construction API client
* Delivery API client
* Contractor route grubu
* Contractor dashboard iskeleti
* Reusable UI componentleri

Oluşturulan ortak componentler:

* Timeline
* ProgressCard
* PhaseBadge
* EmptyState
* ErrorState
* SectionHeader

---

# Devam Eden Sprint

## Sprint 2-B

Contractor Experience

Hedef:

* Contractor Dashboard
* Haftalık Güncellemeler
* Fotoğraf yükleme
* Milestone yönetimi
* Taslak kaydetme
* Yayınlama sistemi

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

## Gürültü Bildirimi

Anonim çalışır.

Gönderen görünmez.

Günde 1 kez gönderilebilir.

KVKK uyumludur.

---

## Construction Module

ConstructionUpdate

ConstructionMilestone

üzerinden çalışır.

---

## Delivery Module

DeliveryFile

üzerinden çalışır.

Dijital teslim süreci ileride genişletilecektir.

---

# Yapılacaklar

Sprint 2-B
Sprint 2-C
Sprint 2-D
Sprint 3 Push Notification
Sprint 4 Ortak Pazar
Sprint 5 Delivery Experience

Bu dosya yeni AI oturumlarında ilk okunacak dosyadır.
