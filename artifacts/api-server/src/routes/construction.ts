/**
 * Construction Routes — İnşaat Modülü
 *
 * Faz koruması:  requirePhase("construction")
 * Rol koruması:  requireRole / blockRoles
 * Modül kilidi:  requireFeature("construction")  [gelecekte aktif edilir]
 *
 * Endpoints:
 *   GET    /construction/updates          — güncelleme listesi (paginated)
 *   POST   /construction/updates          — yeni güncelleme oluştur
 *   PATCH  /construction/updates/:id      — güncelle / yayınla
 *   DELETE /construction/updates/:id      — sil
 *
 *   GET    /construction/milestones       — milestone listesi (sıralı)
 *   POST   /construction/milestones       — yeni milestone
 *   PATCH  /construction/milestones/:id   — tamamlandı işaretle / düzenle
 *   DELETE /construction/milestones/:id   — sil
 *
 *   GET    /construction/progress         — özet ilerleme (public: sales fazında da okunur)
 */

import { Router, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, AuthRequest } from "../middlewares/requireAuth.js";
import { requireRole, blockRoles } from "../middlewares/requireRole.js";
import { requirePhase } from "../middlewares/requirePhase.js";
import { requireContractorSite } from "../middlewares/requireContractorSite.js";

const router = Router();

// ─── Progress özeti (sales + construction fazlarında okunabilir) ──────────────
// Sales fazındaki sakinler inşaat ilerlemesini görebilir — sadece okuma.
router.get(
  "/construction/progress",
  requireAuth,
  requirePhase("sales", "construction", "delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;

    const [milestones, latestUpdate] = await Promise.all([
      prisma.constructionMilestone.findMany({
        where: { siteId },
        orderBy: { order: "asc" },
        select: { id: true, title: true, isCompleted: true, completedAt: true, order: true },
      }),
      prisma.constructionUpdate.findFirst({
        where: { siteId, isPublished: true },
        orderBy: { week: "desc" },
        select: { id: true, title: true, week: true, publishedAt: true },
      }),
    ]);

    const total = milestones.length;
    const completed = milestones.filter((m) => m.isCompleted).length;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

    res.json({
      progressPercent,
      completedMilestones: completed,
      totalMilestones: total,
      milestones,
      latestUpdate: latestUpdate ?? null,
    });
  },
);

// ─── Updates: Güncelleme listesi ─────────────────────────────────────────────
router.get(
  "/construction/updates",
  requireAuth,
  blockRoles("security", "merchant"),
  requireContractorSite(),
  requirePhase("construction", "delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId, role } = (req as AuthRequest).authUser;
    const page = Math.max(1, parseInt(String(req.query["page"] ?? "1")));
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query["limit"] ?? "20"))));

    // Yalnızca admin ve contractor taslakları görebilir; resident yalnızca yayınlanmış içeriği görür
    const publishedOnly = role === "resident";

    const [updates, total] = await Promise.all([
      prisma.constructionUpdate.findMany({
        where: {
          siteId,
          ...(publishedOnly ? { isPublished: true } : {}),
        },
        orderBy: { week: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.constructionUpdate.count({
        where: { siteId, ...(publishedOnly ? { isPublished: true } : {}) },
      }),
    ]);

    res.json({ updates, total, page, limit });
  },
);

// ─── Updates: Yeni güncelleme oluştur ────────────────────────────────────────
router.post(
  "/construction/updates",
  requireAuth,
  requireRole("contractor", "admin"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;

    const { title, body, week, photoUrls, isPublished } = req.body as {
      title?: string;
      body?: string;
      week?: number;
      photoUrls?: string[];
      isPublished?: boolean;
    };

    if (!title?.trim() || !body?.trim() || !week) {
      res.status(400).json({ message: "title, body ve week alanları zorunludur." });
      return;
    }

    const now = new Date();
    const update = await prisma.constructionUpdate.create({
      data: {
        siteId,
        authorId: userId,
        title: title.trim(),
        body: body.trim(),
        week,
        photoUrls: photoUrls ?? [],
        isPublished: isPublished ?? false,
        publishedAt: isPublished ? now : null,
      },
    });

    res.status(201).json(update);
  },
);

// ─── Updates: Güncelle / yayınla ─────────────────────────────────────────────
router.patch(
  "/construction/updates/:id",
  requireAuth,
  requireRole("contractor", "admin"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionUpdate.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId) {
      res.status(404).json({ message: "Güncelleme bulunamadı." });
      return;
    }

    const { title, body, week, photoUrls, isPublished } = req.body as {
      title?: string;
      body?: string;
      week?: number;
      photoUrls?: string[];
      isPublished?: boolean;
    };

    const wasPublished = existing.isPublished;
    const nowPublishing = isPublished === true && !wasPublished;

    const updated = await prisma.constructionUpdate.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(body !== undefined ? { body: body.trim() } : {}),
        ...(week !== undefined ? { week } : {}),
        ...(photoUrls !== undefined ? { photoUrls } : {}),
        ...(isPublished !== undefined ? { isPublished } : {}),
        ...(nowPublishing ? { publishedAt: new Date() } : {}),
      },
    });

    res.json(updated);
  },
);

// ─── Updates: Sil ────────────────────────────────────────────────────────────
router.delete(
  "/construction/updates/:id",
  requireAuth,
  requireRole("contractor", "admin"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionUpdate.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId) {
      res.status(404).json({ message: "Güncelleme bulunamadı." });
      return;
    }

    await prisma.constructionUpdate.delete({ where: { id } });
    res.json({ message: "Güncelleme silindi." });
  },
);

// ─── Milestones: Liste ────────────────────────────────────────────────────────
router.get(
  "/construction/milestones",
  requireAuth,
  blockRoles("security", "merchant"),
  requireContractorSite(),
  requirePhase("sales", "construction", "delivery", "living"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;

    const milestones = await prisma.constructionMilestone.findMany({
      where: { siteId },
      orderBy: { order: "asc" },
    });

    res.json(milestones);
  },
);

// ─── Milestones: Yeni oluştur ─────────────────────────────────────────────────
router.post(
  "/construction/milestones",
  requireAuth,
  requireRole("admin", "contractor"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;

    const { title, order } = req.body as { title?: string; order?: number };

    if (!title?.trim()) {
      res.status(400).json({ message: "title alanı zorunludur." });
      return;
    }

    // Sıradaki order değerini otomatik hesapla
    let nextOrder = order;
    if (nextOrder === undefined) {
      const last = await prisma.constructionMilestone.findFirst({
        where: { siteId },
        orderBy: { order: "desc" },
        select: { order: true },
      });
      nextOrder = (last?.order ?? -1) + 1;
    }

    const milestone = await prisma.constructionMilestone.create({
      data: {
        siteId,
        title: title.trim(),
        order: nextOrder,
      },
    });

    res.status(201).json(milestone);
  },
);

// ─── Milestones: Güncelle / tamamlandı işaretle ───────────────────────────────
router.patch(
  "/construction/milestones/:id",
  requireAuth,
  requireRole("admin", "contractor"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionMilestone.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId) {
      res.status(404).json({ message: "Kilometre taşı bulunamadı." });
      return;
    }

    const { title, isCompleted, order } = req.body as {
      title?: string;
      isCompleted?: boolean;
      order?: number;
    };

    const wasCompleted = existing.isCompleted;
    const nowCompleting = isCompleted === true && !wasCompleted;
    const nowUncompleting = isCompleted === false && wasCompleted;

    const updated = await prisma.constructionMilestone.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(order !== undefined ? { order } : {}),
        ...(isCompleted !== undefined ? { isCompleted } : {}),
        ...(nowCompleting ? { completedAt: new Date() } : {}),
        ...(nowUncompleting ? { completedAt: null } : {}),
      },
    });

    res.json(updated);
  },
);

// ─── Milestones: Sil ─────────────────────────────────────────────────────────
router.delete(
  "/construction/milestones/:id",
  requireAuth,
  requireRole("admin", "contractor"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionMilestone.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId) {
      res.status(404).json({ message: "Kilometre taşı bulunamadı." });
      return;
    }

    await prisma.constructionMilestone.delete({ where: { id } });
    res.json({ message: "Kilometre taşı silindi." });
  },
);

export default router;
