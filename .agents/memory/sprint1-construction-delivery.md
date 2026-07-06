---
name: Sprint 1 — Construction & Delivery Architecture
description: Mimari kurallar, soft delete, audit log, push notification ve Socket.IO entegrasyonu
---

# Sprint 1 Construction & Delivery Architecture

## Rules applied
- **Soft Delete**: `ConstructionUpdate.deletedAt` + `DeliveryFile.deletedAt` — tüm GET handler'lar `deletedAt: null` filtreler
- **Audit Log**: `addAuditLog()` (→ `payment_audit_logs` tablosu, `paymentId`/`userPaymentId` nullable) — tüm POST/PATCH/DELETE kritik işlemler
- **Push Notification**: `notificationService.send()` → try/catch korumalı; `construction_update` yayınlama + `construction_milestone` tamamlama tetikler; `toRoles: ["resident"]`
- **Socket.IO**: `getIO()?.to(`site:${siteId}`).emit(event, payload)` — events: `construction:update_created`, `construction:update_published`, `construction:update_updated`, `construction:update_deleted`, `construction:milestone_created`, `construction:milestone_updated`, `delivery:file_signed`, `delivery:file_updated`
- **mediaItems**: `Json[] @default([])` — `{type:"image"|"video", url, thumbnailUrl?, caption?, durationSecs?}` — `photoUrls` geriye dönük uyumluluk için korunur, `extractPhotoUrls()` ile senkronize edilir

**Why:** Sprint 1 mimari kuralları gereği tüm kritik işlemler izlenebilir + gerçek zamanlı + push bildirimli olmalı.

## Delivery bulk soft-delete edge case
`POST /delivery/files/bulk` — `(siteId, unitKey)` unique constraint nedeniyle soft-deleted kayıtlar `createMany` ile yeniden oluşturulamaz.
Fix: `toCreate` (yeni) + `toReactivate` (soft-deleted olanlar `updateMany` ile deletedAt:null, status:pending reset) ayrımı yapılır.

**Why:** Unique constraint DB seviyesinde; `createMany + skipDuplicates` silinen kaydı oluşturamaz, sessizce atlar.

## DB sync method
Proje `prisma db push` kullanır (migrate değil) — yeni alanlar için SQL migration dosyası üretilmez, direkt push ile sync olur. Migration status'daki "unapplied" uyarıları bu nedenle normaldir.
