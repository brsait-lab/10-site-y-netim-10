/**
 * Construction Routes — İnşaat Modülü (Sprint 1)
 *
 * Mimari kurallar:
 *   - Soft Delete:  ConstructionUpdate.deletedAt ile silinir; GET'ler deletedAt:null filtreler
 *   - Audit Log:    POST/PATCH/DELETE işlemleri PaymentAuditLog'a yazılır
 *   - Push Notif:   Update yayınlanınca tüm residentlere bildirim gider (NotificationService)
 *   - Socket.IO:    Anahtar olaylar site odası üzerinden gerçek zamanlı iletilir
 *   - Media:        mediaItems JSON[] — {type:"image"|"video", url, thumbnailUrl?, caption?}
 *                   photoUrls korunur (geriye dönük uyumluluk)
 *
 * Faz koruması:  requirePhase("construction")  — yazma işlemleri
 * Rol koruması:  requireRole / blockRoles
 *
 * Endpoints:
 *   GET    /construction/updates           — zaman tüneli listesi (paginated, soft-delete filtered)
 *   POST   /construction/updates           — yeni güncelleme oluştur
 *   PATCH  /construction/updates/:id       — güncelle / yayınla
 *   DELETE /construction/updates/:id       — soft delete
 *
 *   GET    /construction/milestones        — milestone listesi (sıralı)
 *   POST   /construction/milestones        — yeni milestone
 *   PATCH  /construction/milestones/:id    — tamamlandı işaretle / düzenle
 *   DELETE /construction/milestones/:id    — hard delete
 *
 *   GET    /construction/progress          — özet ilerleme (tüm fazlarda okunabilir)
 */

import { Router, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, AuthRequest } from "../middlewares/requireAuth.js";
import { requireRole, blockRoles } from "../middlewares/requireRole.js";
import { requirePhase } from "../middlewares/requirePhase.js";
import { requireContractorSite } from "../middlewares/requireContractorSite.js";
import { addAuditLog } from "../lib/audit.js";
import { notificationService } from "../services/NotificationService.js";
import { getIO } from "../lib/wsState.js";
import { logger } from "../lib/logger.js";

const router = Router();

// ── MediaItem tipi (ileride video için genişletilebilir) ──────────────────────
interface MediaItem {
  type: "image" | "video";
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  durationSecs?: number; // video için
}

/** mediaItems içindeki image kayıtlarından geriye dönük photoUrls üretir */
function extractPhotoUrls(items: MediaItem[]): string[] {
  return items.filter((m) => m.type === "image").map((m) => m.url);
}

/** photoUrls dizisini MediaItem formatına çevirir */
function photoUrlsToMediaItems(urls: string[]): MediaItem[] {
  return urls.map((url) => ({ type: "image" as const, url }));
}

// ─── Progress özeti (sales + tüm fazlarda okunabilir) ────────────────────────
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
        where: { siteId, isPublished: true, deletedAt: null },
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

// ─── Updates: Zaman tüneli listesi ───────────────────────────────────────────
// Timeline mantığı: haftaya göre DESC sıralı, sayfalandırılmış, soft-delete filtered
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

    // Sakinler yalnızca yayınlanmış güncellemeleri görür
    const publishedOnly = role === "resident";

    const where = {
      siteId,
      deletedAt: null,
      ...(publishedOnly ? { isPublished: true } : {}),
    };

    const [updates, total] = await Promise.all([
      prisma.constructionUpdate.findMany({
        where,
        orderBy: { week: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.constructionUpdate.count({ where }),
    ]);

    res.json({ updates, total, page, limit, hasMore: page * limit < total });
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

    const { title, body, week, photoUrls, mediaItems, isPublished } = req.body as {
      title?: string;
      body?: string;
      week?: number;
      photoUrls?: string[];
      mediaItems?: MediaItem[];
      isPublished?: boolean;
    };

    if (!title?.trim() || !body?.trim() || !week) {
      res.status(400).json({ message: "title, body ve week alanları zorunludur." });
      return;
    }

    // mediaItems önceliklidir; yoksa photoUrls'den dönüştür
    const resolvedMediaItems: MediaItem[] =
      mediaItems ?? (photoUrls ? photoUrlsToMediaItems(photoUrls) : []);
    const resolvedPhotoUrls = extractPhotoUrls(resolvedMediaItems);

    const now = new Date();
    const publishing = isPublished === true;

    const update = await prisma.constructionUpdate.create({
      data: {
        siteId,
        authorId: userId,
        title: title.trim(),
        body: body.trim(),
        week,
        photoUrls: resolvedPhotoUrls,
        mediaItems: resolvedMediaItems as object[],
        isPublished: publishing,
        publishedAt: publishing ? now : null,
      },
    });

    // Audit log
    await addAuditLog({
      siteId,
      action: publishing ? "construction_update_created_published" : "construction_update_created",
      performedBy: userId,
      note: `Hafta ${week}: "${title.trim()}"`,
    });

    // Socket.IO — anlık bildirim
    const io = getIO();
    if (io) {
      io.to(`site:${siteId}`).emit("construction:update_created", {
        siteId,
        updateId: update.id,
        week,
        title: update.title,
        isPublished: update.isPublished,
        createdAt: update.createdAt.toISOString(),
      });
    }

    // Push notification — yayınlanarak oluşturulduysa hemen gönder
    if (publishing) {
      try {
        await notificationService.send({
          siteId,
          type: "construction_update",
          title: `📍 Hafta ${week} — İnşaat Güncellemesi`,
          message: update.title,
          fromUserId: userId,
          fromName: "Müteahhit",
          toRoles: ["resident"],
          toUserIds: [],
        });
      } catch (err) {
        logger.warn({ err, updateId: update.id }, "[CONSTRUCTION] Push notification gönderilemedi");
      }
    }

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
    const { siteId, userId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionUpdate.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId || existing.deletedAt !== null) {
      res.status(404).json({ message: "Güncelleme bulunamadı." });
      return;
    }

    const { title, body, week, photoUrls, mediaItems, isPublished } = req.body as {
      title?: string;
      body?: string;
      week?: number;
      photoUrls?: string[];
      mediaItems?: MediaItem[];
      isPublished?: boolean;
    };

    // mediaItems güncelleniyorsa photoUrls'u senkronize et
    let resolvedMediaItems: MediaItem[] | undefined;
    let resolvedPhotoUrls: string[] | undefined;
    if (mediaItems !== undefined) {
      resolvedMediaItems = mediaItems;
      resolvedPhotoUrls = extractPhotoUrls(mediaItems);
    } else if (photoUrls !== undefined) {
      resolvedPhotoUrls = photoUrls;
      resolvedMediaItems = photoUrlsToMediaItems(photoUrls);
    }

    const wasPublished = existing.isPublished;
    const nowPublishing = isPublished === true && !wasPublished;
    const nowUnpublishing = isPublished === false && wasPublished;
    const now = new Date();

    const updated = await prisma.constructionUpdate.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(body !== undefined ? { body: body.trim() } : {}),
        ...(week !== undefined ? { week } : {}),
        ...(resolvedPhotoUrls !== undefined ? { photoUrls: resolvedPhotoUrls } : {}),
        ...(resolvedMediaItems !== undefined ? { mediaItems: resolvedMediaItems as object[] } : {}),
        ...(isPublished !== undefined ? { isPublished } : {}),
        ...(nowPublishing ? { publishedAt: now } : {}),
        ...(nowUnpublishing ? { publishedAt: null } : {}),
      },
    });

    // Audit log
    const action = nowPublishing
      ? "construction_update_published"
      : nowUnpublishing
        ? "construction_update_unpublished"
        : "construction_update_edited";

    await addAuditLog({
      siteId,
      action,
      performedBy: userId,
      note: `Güncelleme #${id} — Hafta ${existing.week}: "${existing.title}"`,
    });

    // Socket.IO
    const io = getIO();
    if (io) {
      const event = nowPublishing ? "construction:update_published" : "construction:update_updated";
      io.to(`site:${siteId}`).emit(event, {
        siteId,
        updateId: updated.id,
        week: updated.week,
        title: updated.title,
        isPublished: updated.isPublished,
        updatedAt: now.toISOString(),
      });
    }

    // Push notification — yayınlanınca resident'lara bildir
    if (nowPublishing) {
      try {
        await notificationService.send({
          siteId,
          type: "construction_update",
          title: `📍 Hafta ${updated.week} — İnşaat Güncellemesi`,
          message: updated.title,
          fromUserId: userId,
          fromName: "Müteahhit",
          toRoles: ["resident"],
          toUserIds: [],
        });
      } catch (err) {
        logger.warn({ err, updateId: updated.id }, "[CONSTRUCTION] Push notification gönderilemedi");
      }
    }

    res.json(updated);
  },
);

// ─── Updates: Soft Delete ─────────────────────────────────────────────────────
router.delete(
  "/construction/updates/:id",
  requireAuth,
  requireRole("contractor", "admin"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionUpdate.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId || existing.deletedAt !== null) {
      res.status(404).json({ message: "Güncelleme bulunamadı." });
      return;
    }

    await prisma.constructionUpdate.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    // Audit log
    await addAuditLog({
      siteId,
      action: "construction_update_deleted",
      performedBy: userId,
      note: `Güncelleme silindi — Hafta ${existing.week}: "${existing.title}"`,
    });

    // Socket.IO — bağlı istemcilerin listeden kaldırmasını sağla
    const io = getIO();
    if (io) {
      io.to(`site:${siteId}`).emit("construction:update_deleted", {
        siteId,
        updateId: id,
        deletedAt: new Date().toISOString(),
      });
    }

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
    const { siteId, userId } = (req as AuthRequest).authUser;

    const { title, order } = req.body as { title?: string; order?: number };

    if (!title?.trim()) {
      res.status(400).json({ message: "title alanı zorunludur." });
      return;
    }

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
      data: { siteId, title: title.trim(), order: nextOrder },
    });

    await addAuditLog({
      siteId,
      action: "construction_milestone_created",
      performedBy: userId,
      note: `Kilometre taşı oluşturuldu: "${title.trim()}"`,
    });

    const io = getIO();
    if (io) {
      io.to(`site:${siteId}`).emit("construction:milestone_created", {
        siteId,
        milestoneId: milestone.id,
        title: milestone.title,
        order: milestone.order,
      });
    }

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
    const { siteId, userId } = (req as AuthRequest).authUser;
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

    // Tamamlandı işaretlemek kritik bir olay — audit log
    if (nowCompleting || nowUncompleting) {
      await addAuditLog({
        siteId,
        action: nowCompleting ? "construction_milestone_completed" : "construction_milestone_uncompleted",
        performedBy: userId,
        note: `Kilometre taşı: "${existing.title}"`,
      });

      // Socket.IO — ilerleme takibi için anlık emit
      const io = getIO();
      if (io) {
        io.to(`site:${siteId}`).emit("construction:milestone_updated", {
          siteId,
          milestoneId: id,
          isCompleted: updated.isCompleted,
          completedAt: updated.completedAt?.toISOString() ?? null,
        });
      }

      // Milestone tamamlandıysa residentlara push bildir
      if (nowCompleting) {
        try {
          await notificationService.send({
            siteId,
            type: "construction_milestone",
            title: "✅ İnşaat Aşaması Tamamlandı",
            message: existing.title,
            fromUserId: userId,
            fromName: "Müteahhit",
            toRoles: ["resident"],
            toUserIds: [],
          });
        } catch (err) {
          logger.warn({ err, milestoneId: id }, "[CONSTRUCTION] Milestone push notification gönderilemedi");
        }
      }
    }

    res.json(updated);
  },
);

// ─── Milestones: Hard Delete ──────────────────────────────────────────────────
router.delete(
  "/construction/milestones/:id",
  requireAuth,
  requireRole("admin", "contractor"),
  requireContractorSite(),
  requirePhase("construction"),
  async (req: Request, res: Response) => {
    const { siteId, userId } = (req as AuthRequest).authUser;
    const { id } = req.params as { id: string };

    const existing = await prisma.constructionMilestone.findUnique({ where: { id } });
    if (!existing || existing.siteId !== siteId) {
      res.status(404).json({ message: "Kilometre taşı bulunamadı." });
      return;
    }

    await prisma.constructionMilestone.delete({ where: { id } });

    await addAuditLog({
      siteId,
      action: "construction_milestone_deleted",
      performedBy: userId,
      note: `Kilometre taşı silindi: "${existing.title}"`,
    });

    res.json({ message: "Kilometre taşı silindi." });
  },
);

export default router;
