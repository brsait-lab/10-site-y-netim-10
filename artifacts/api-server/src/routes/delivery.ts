/**
 * Delivery Routes — Teslim Modülü (Sprint 1)
 *
 * Mimari kurallar:
 *   - Soft Delete:  DeliveryFile.deletedAt ile işaretlenir; GET'ler deletedAt:null filtreler
 *   - Audit Log:    İmza, durum değişikliği ve atama işlemleri audit log'a yazılır
 *   - Socket.IO:    İmza ve durum değişikliği gerçek zamanlı iletilir
 *
 * Faz koruması:  requirePhase("delivery") veya ("delivery","living")
 * Rol koruması:  requireRole / blockRoles
 *
 * Endpoints:
 *   GET    /delivery/files                  — tüm teslim dosyaları (admin, soft-delete filtered)
 *   GET    /delivery/files/:unitKey         — tek daire teslim dosyası
 *   POST   /delivery/files/bulk             — template'den toplu oluştur (admin)
 *   PATCH  /delivery/files/:unitKey/sign    — dijital imza (yalnızca resident)
 *   PATCH  /delivery/files/:unitKey         — durum / notlar / atama güncelleme (admin)
 *   DELETE /delivery/files/:unitKey         — soft delete (admin)
 *
 * v2'de eklenecek:
 *   POST /delivery/files/:unitKey/meters    — sayaç kaydı (MeterReading tablosu)
 *   POST /delivery/files/:unitKey/protocol  — tutanak (DeliveryProtocol tablosu)
 *   POST /delivery/files/:unitKey/warranty  — garanti belgesi (WarrantyDocument tablosu)
 */

import { Router, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, AuthRequest } from "../middlewares/requireAuth.js";
import { requireRole, blockRoles } from "../middlewares/requireRole.js";
import { requirePhase } from "../middlewares/requirePhase.js";
import { addAuditLog } from "../lib/audit.js";
import { getIO } from "../lib/wsState.js";

const router = Router();

// ─── Teslim dosyaları listesi (admin) ────────────────────────────────────────
router.get(
  "/delivery/files",
  requireAuth,
  requireRole("admin"),
  requirePhase("delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;
    const status = req.query["status"] as string | undefined;

    const files = await prisma.deliveryFile.findMany({
      where: {
        siteId,
        deletedAt: null,
        ...(status ? { status } : {}),
      },
      orderBy: { unitKey: "asc" },
    });

    const total = files.length;
    const signed = files.filter((f) => f.status === "signed").length;
    const pending = files.filter((f) => f.status === "pending").length;
    const disputed = files.filter((f) => f.status === "disputed").length;

    res.json({
      files,
      summary: { total, signed, pending, disputed },
    });
  },
);

// ─── Tek daire teslim dosyası ─────────────────────────────────────────────────
router.get(
  "/delivery/files/:unitKey",
  requireAuth,
  blockRoles("security", "merchant"),
  requirePhase("delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId, role, userId } = (req as AuthRequest).authUser;
    const unitKey = decodeURIComponent(req.params["unitKey"] as string);

    const file = await prisma.deliveryFile.findUnique({
      where: { siteId_unitKey: { siteId, unitKey } },
    });

    if (!file || file.deletedAt !== null) {
      res.status(404).json({ message: "Teslim dosyası bulunamadı." });
      return;
    }

    // Sakin yalnızca kendi dairesini görebilir
    if (role === "resident" && file.userId !== userId) {
      res.status(403).json({ message: "Bu teslim dosyasına erişim yetkiniz yok." });
      return;
    }

    res.json(file);
  },
);

// ─── Toplu teslim dosyası oluştur (admin — template'den) ─────────────────────
router.post(
  "/delivery/files/bulk",
  requireAuth,
  requireRole("admin"),
  requirePhase("delivery"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;
    const { unitKeys: bodyKeys } = req.body as { unitKeys?: string[] };

    let unitKeys: string[];

    if (bodyKeys && bodyKeys.length > 0) {
      unitKeys = bodyKeys;
    } else {
      const site = await prisma.site.findUnique({
        where: { id: siteId },
        select: { generatedUnitKeys: true },
      });

      if (!site || site.generatedUnitKeys.length === 0) {
        res.status(400).json({
          message:
            "unitKeys listesi boş ve site için oluşturulmuş daire anahtarı bulunamadı. Önce /sites/:id/generate-units çalıştırın.",
        });
        return;
      }

      unitKeys = site.generatedUnitKeys;
    }

    // Tüm mevcut kayıtları (silinmiş dahil) çek — unique constraint (siteId, unitKey) var
    const allExisting = await prisma.deliveryFile.findMany({
      where: { siteId },
      select: { unitKey: true, deletedAt: true },
    });
    const activeKeys = new Set(allExisting.filter((f) => f.deletedAt === null).map((f) => f.unitKey));
    const softDeletedKeys = new Set(allExisting.filter((f) => f.deletedAt !== null).map((f) => f.unitKey));

    const toCreate = unitKeys.filter((k) => !activeKeys.has(k) && !softDeletedKeys.has(k));
    const toReactivate = unitKeys.filter((k) => softDeletedKeys.has(k));
    const skipped = unitKeys.filter((k) => activeKeys.has(k));

    if (toCreate.length === 0 && toReactivate.length === 0) {
      res.json({
        created: 0,
        reactivated: 0,
        skipped: skipped.length,
        message: "Tüm daireler için teslim dosyası zaten mevcut.",
      });
      return;
    }

    // 1. Yeni kayıtları oluştur
    if (toCreate.length > 0) {
      await prisma.deliveryFile.createMany({
        data: toCreate.map((unitKey) => ({ siteId, unitKey })),
        skipDuplicates: true,
      });
    }

    // 2. Soft-deleted kayıtları sıfırlayarak reaktive et
    if (toReactivate.length > 0) {
      await prisma.deliveryFile.updateMany({
        where: { siteId, unitKey: { in: toReactivate }, deletedAt: { not: null } },
        data: { deletedAt: null, status: "pending", signedAt: null, signerIp: null, notes: null, fileUrl: null, userId: null },
      });
    }

    const totalAffected = toCreate.length + toReactivate.length;
    await addAuditLog({
      siteId,
      action: "delivery_files_bulk_created",
      performedBy: userId,
      note: `${toCreate.length} oluşturuldu, ${toReactivate.length} reaktive edildi (toplam ${totalAffected} daire)`,
    });

    res.status(201).json({
      created: toCreate.length,
      reactivated: toReactivate.length,
      skipped: skipped.length,
      unitKeys: [...toCreate, ...toReactivate],
    });
  },
);

// ─── Dijital imza (yalnızca resident) ────────────────────────────────────────
// Admin/contractor için durum yönetimi: PATCH /delivery/files/:unitKey
router.patch(
  "/delivery/files/:unitKey/sign",
  requireAuth,
  requireRole("resident"),
  requirePhase("delivery"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;
    const unitKey = decodeURIComponent(req.params["unitKey"] as string);

    const file = await prisma.deliveryFile.findUnique({
      where: { siteId_unitKey: { siteId, unitKey } },
    });

    if (!file || file.deletedAt !== null) {
      res.status(404).json({ message: "Teslim dosyası bulunamadı." });
      return;
    }

    if (file.status === "signed") {
      res.status(409).json({ message: "Bu teslim dosyası zaten imzalanmış." });
      return;
    }

    // Atanmamış dosya imzalanamaz — admin önce PATCH /delivery/files/:unitKey ile atama yapmalı
    if (file.userId === null) {
      res.status(403).json({
        message: "Bu daire henüz bir kullanıcıya atanmamış. Yöneticinizle iletişime geçin.",
      });
      return;
    }

    // Resident yalnızca kendi dairesini imzalayabilir
    if (file.userId !== userId) {
      res.status(403).json({ message: "Bu teslim dosyasını imzalama yetkiniz yok." });
      return;
    }

    const { notes, fileUrl } = req.body as { notes?: string; fileUrl?: string };

    const signerIp =
      (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ??
      req.socket.remoteAddress ??
      null;

    const updated = await prisma.deliveryFile.update({
      where: { siteId_unitKey: { siteId, unitKey } },
      data: {
        status: "signed",
        signedAt: new Date(),
        signerIp,
        ...(notes !== undefined ? { notes } : {}),
        ...(fileUrl !== undefined ? { fileUrl } : {}),
      },
    });

    // Audit log
    await addAuditLog({
      siteId,
      action: "delivery_file_signed",
      performedBy: userId,
      note: `Daire ${unitKey} teslim belgesi imzalandı (IP: ${signerIp ?? "bilinmiyor"})`,
    });

    // Socket.IO — admin paneli anlık güncellensin
    const io = getIO();
    if (io) {
      io.to(`site:${siteId}`).emit("delivery:file_signed", {
        siteId,
        unitKey,
        fileId: updated.id,
        signedAt: updated.signedAt?.toISOString(),
        userId,
      });
    }

    res.json(updated);
  },
);

// ─── Teslim dosyası güncelle (admin — durum, notlar, atama) ──────────────────
router.patch(
  "/delivery/files/:unitKey",
  requireAuth,
  requireRole("admin"),
  requirePhase("delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;
    const unitKey = decodeURIComponent(req.params["unitKey"] as string);

    const file = await prisma.deliveryFile.findUnique({
      where: { siteId_unitKey: { siteId, unitKey } },
    });

    if (!file || file.deletedAt !== null) {
      res.status(404).json({ message: "Teslim dosyası bulunamadı." });
      return;
    }

    const { status, notes, fileUrl, userId: assignedUserId } = req.body as {
      status?: string;
      notes?: string;
      fileUrl?: string;
      userId?: string;
    };

    const validStatuses = ["pending", "signed", "disputed"];
    if (status && !validStatuses.includes(status)) {
      res.status(400).json({
        message: `Geçersiz durum. İzin verilenler: ${validStatuses.join(", ")}`,
      });
      return;
    }

    const updated = await prisma.deliveryFile.update({
      where: { siteId_unitKey: { siteId, unitKey } },
      data: {
        ...(status !== undefined ? { status } : {}),
        ...(notes !== undefined ? { notes } : {}),
        ...(fileUrl !== undefined ? { fileUrl } : {}),
        ...(assignedUserId !== undefined ? { userId: assignedUserId } : {}),
      },
    });

    // Durum veya atama değiştiyse audit log yaz
    const statusChanged = status !== undefined && status !== file.status;
    const userChanged = assignedUserId !== undefined && assignedUserId !== file.userId;

    if (statusChanged || userChanged) {
      await addAuditLog({
        siteId,
        action: statusChanged ? "delivery_file_status_changed" : "delivery_file_user_assigned",
        performedBy: userId,
        note: statusChanged
          ? `Daire ${unitKey}: ${file.status} → ${status}`
          : `Daire ${unitKey} kullanıcıya atandı: ${assignedUserId}`,
      });

      const io = getIO();
      if (io) {
        io.to(`site:${siteId}`).emit("delivery:file_updated", {
          siteId,
          unitKey,
          fileId: updated.id,
          status: updated.status,
          userId: updated.userId,
        });
      }
    }

    res.json(updated);
  },
);

// ─── Teslim dosyası soft delete (admin) ──────────────────────────────────────
router.delete(
  "/delivery/files/:unitKey",
  requireAuth,
  requireRole("admin"),
  requirePhase("delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;
    const unitKey = decodeURIComponent(req.params["unitKey"] as string);

    const file = await prisma.deliveryFile.findUnique({
      where: { siteId_unitKey: { siteId, unitKey } },
    });

    if (!file || file.deletedAt !== null) {
      res.status(404).json({ message: "Teslim dosyası bulunamadı." });
      return;
    }

    await prisma.deliveryFile.update({
      where: { siteId_unitKey: { siteId, unitKey } },
      data: { deletedAt: new Date() },
    });

    await addAuditLog({
      siteId,
      action: "delivery_file_deleted",
      performedBy: userId,
      note: `Daire ${unitKey} teslim dosyası silindi (durum: ${file.status})`,
    });

    res.json({ message: "Teslim dosyası silindi." });
  },
);

export default router;
