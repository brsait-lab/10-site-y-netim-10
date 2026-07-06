/**
 * Delivery Routes — Teslim Modülü
 *
 * Faz koruması:  requirePhase("delivery") veya ("delivery","living")
 * Rol koruması:  requireRole / blockRoles
 *
 * Endpoints:
 *   GET    /delivery/files              — tüm teslim dosyaları (admin görür)
 *   GET    /delivery/files/:unitKey     — tek daire teslim dosyası
 *   POST   /delivery/files/bulk         — template'den toplu oluştur (admin)
 *   PATCH  /delivery/files/:unitKey/sign — dijital imza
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

    if (!file) {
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
    const { siteId } = (req as AuthRequest).authUser;

    // Site'ın generatedUnitKeys listesinden veya body'den unitKey listesi alınır
    const { unitKeys: bodyKeys } = req.body as { unitKeys?: string[] };

    let unitKeys: string[];

    if (bodyKeys && bodyKeys.length > 0) {
      unitKeys = bodyKeys;
    } else {
      // generatedUnitKeys'ten otomatik al
      const site = await prisma.site.findUnique({
        where: { id: siteId },
        select: { generatedUnitKeys: true },
      });

      if (!site || site.generatedUnitKeys.length === 0) {
        res.status(400).json({
          message: "unitKeys listesi boş ve site için oluşturulmuş daire anahtarı bulunamadı. Önce /sites/:id/generate-units çalıştırın.",
        });
        return;
      }

      unitKeys = site.generatedUnitKeys;
    }

    // Mevcut olanları atla, yeni olanları oluştur
    const existing = await prisma.deliveryFile.findMany({
      where: { siteId },
      select: { unitKey: true },
    });
    const existingKeys = new Set(existing.map((f) => f.unitKey));
    const newKeys = unitKeys.filter((k) => !existingKeys.has(k));

    if (newKeys.length === 0) {
      res.json({ created: 0, skipped: unitKeys.length, message: "Tüm daireler için teslim dosyası zaten mevcut." });
      return;
    }

    await prisma.deliveryFile.createMany({
      data: newKeys.map((unitKey) => ({ siteId, unitKey })),
      skipDuplicates: true,
    });

    res.status(201).json({
      created: newKeys.length,
      skipped: existingKeys.size,
      unitKeys: newKeys,
    });
  },
);

// ─── Dijital imza ─────────────────────────────────────────────────────────────
// Yalnızca resident rolü imza atabilir; kendi dairesine ait dosyayı imzalar.
// Admin/contractor imza simüle etmek için PATCH /delivery/files/:unitKey (status alanı) kullanır.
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

    if (!file) {
      res.status(404).json({ message: "Teslim dosyası bulunamadı." });
      return;
    }

    if (file.status === "signed") {
      res.status(409).json({ message: "Bu teslim dosyası zaten imzalanmış." });
      return;
    }

    // Dosya bir residente atanmamışsa imzalanamaz — admin önce PATCH /delivery/files/:unitKey ile atama yapmalı
    if (file.userId === null) {
      res.status(403).json({
        message: "Bu daire henüz bir kullanıcıya atanmamış. Yöneticinizle iletişime geçin.",
      });
      return;
    }

    // Resident yalnızca kendine atanmış daireyi imzalayabilir
    if (file.userId !== userId) {
      res.status(403).json({ message: "Bu teslim dosyasını imzalama yetkiniz yok." });
      return;
    }

    const { notes, fileUrl } = req.body as { notes?: string; fileUrl?: string };

    // IP adresini al (proxy header dahil)
    const signerIp =
      (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim()
      ?? req.socket.remoteAddress
      ?? null;

    const updated = await prisma.deliveryFile.update({
      where: { siteId_unitKey: { siteId, unitKey } },
      data: {
        status: "signed",
        signedAt: new Date(),
        signerIp,
        userId: file.userId ?? userId,
        ...(notes !== undefined ? { notes } : {}),
        ...(fileUrl !== undefined ? { fileUrl } : {}),
      },
    });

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
    const { siteId } = (req as AuthRequest).authUser;
    const unitKey = decodeURIComponent(req.params["unitKey"] as string);

    const file = await prisma.deliveryFile.findUnique({
      where: { siteId_unitKey: { siteId, unitKey } },
    });

    if (!file) {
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
      res.status(400).json({ message: `Geçersiz durum. İzin verilenler: ${validStatuses.join(", ")}` });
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

    res.json(updated);
  },
);

export default router;
