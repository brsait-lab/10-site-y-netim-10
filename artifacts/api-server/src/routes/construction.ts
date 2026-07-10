import { Router, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, AuthRequest } from "../middlewares/requireAuth.js";
import { blockRoles } from "../middlewares/requireRole.js";
import { requireActiveSubscription } from "../middlewares/requireActiveSubscription.js";
import { addAuditLog } from "../lib/audit.js";

const router = Router();
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;

const MILESTONE_STATUSES = ["planned", "in_progress", "completed", "cancelled"] as const;

function parsePagination(req: Request): { limit: number; offset: number } {
  const rawLimit = parseInt((req.query["limit"] as string) ?? "", 10);
  const rawOffset = parseInt((req.query["offset"] as string) ?? "0", 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, MAX_LIMIT) : DEFAULT_LIMIT;
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
  return { limit, offset };
}

function toConstructionUpdateDto(u: {
  id: string; siteId: string; title: string; description: string;
  photoUrls: string[]; createdBy: string; cancelledAt: Date | null;
  createdAt: Date; updatedAt: Date;
}) {
  return {
    id: u.id,
    siteId: u.siteId,
    title: u.title,
    description: u.description,
    photoUrls: u.photoUrls,
    createdBy: u.createdBy,
    cancelledAt: u.cancelledAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

function toConstructionMilestoneDto(m: {
  id: string; siteId: string; title: string; description: string;
  status: string; dueDate: string | null; completedAt: Date | null;
  createdBy: string; cancelledAt: Date | null; createdAt: Date; updatedAt: Date;
}) {
  return {
    id: m.id,
    siteId: m.siteId,
    title: m.title,
    description: m.description,
    status: m.status,
    dueDate: m.dueDate ?? undefined,
    completedAt: m.completedAt?.toISOString() ?? null,
    createdBy: m.createdBy,
    cancelledAt: m.cancelledAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

// ── ConstructionUpdate ──────────────────────────────────────────────────────

router.get("/construction/updates", requireAuth, async (req: Request, res: Response) => {
  const { siteId } = (req as AuthRequest).authUser;
  const includeCancelled = req.query["includeCancelled"] === "true";
  const { limit, offset } = parsePagination(req);

  const rows = await prisma.constructionUpdate.findMany({
    where: {
      siteId,
      ...(!includeCancelled ? { cancelledAt: null } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    skip: offset,
  });
  res.json(rows.map(toConstructionUpdateDto));
});

router.post(
  "/construction/updates",
  requireAuth,
  blockRoles("merchant", "resident", "security"),
  requireActiveSubscription(),
  async (req: Request, res: Response) => {
    const { userId: createdBy, siteId } = (req as AuthRequest).authUser;
    const body = req.body as { title?: string; description?: string; photoUrls?: string[] };

    if (!body.title || !body.title.trim()) {
      res.status(400).json({ message: "title gereklidir." });
      return;
    }
    if (body.photoUrls !== undefined && !Array.isArray(body.photoUrls)) {
      res.status(400).json({ message: "photoUrls bir dizi olmalıdır." });
      return;
    }

    const update = await prisma.constructionUpdate.create({
      data: {
        siteId,
        title: body.title.trim(),
        description: body.description ?? "",
        photoUrls: body.photoUrls ?? [],
        createdBy,
      },
    });

    await addAuditLog({
      siteId,
      action: "construction_update_created",
      performedBy: createdBy,
      note: `İnşaat güncellemesi: ${update.title}`,
    });

    res.status(201).json(toConstructionUpdateDto(update));
  },
);

router.delete(
  "/construction/updates/:id",
  requireAuth,
  blockRoles("merchant", "resident", "security"),
  async (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const { siteId, userId } = (req as AuthRequest).authUser;

    const update = await prisma.constructionUpdate.findUnique({ where: { id } });
    if (!update || update.siteId !== siteId) {
      res.status(404).json({ message: "Kayıt bulunamadı." });
      return;
    }
    if (update.cancelledAt) {
      res.status(400).json({ message: "Bu kayıt zaten silinmiş." });
      return;
    }

    const cancelled = await prisma.constructionUpdate.update({
      where: { id },
      data: { cancelledAt: new Date() },
    });

    await addAuditLog({
      siteId,
      action: "construction_update_cancelled",
      performedBy: userId,
      note: `İnşaat güncellemesi iptal: ${update.title}`,
    });

    res.json(toConstructionUpdateDto(cancelled));
  },
);

// ── ConstructionMilestone ───────────────────────────────────────────────────

router.get("/construction/milestones", requireAuth, async (req: Request, res: Response) => {
  const { siteId } = (req as AuthRequest).authUser;
  const includeCancelled = req.query["includeCancelled"] === "true";
  const status = req.query["status"] as string | undefined;
  const { limit, offset } = parsePagination(req);

  const rows = await prisma.constructionMilestone.findMany({
    where: {
      siteId,
      ...(!includeCancelled ? { cancelledAt: null } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    skip: offset,
  });
  res.json(rows.map(toConstructionMilestoneDto));
});

router.post(
  "/construction/milestones",
  requireAuth,
  blockRoles("merchant", "resident", "security"),
  requireActiveSubscription(),
  async (req: Request, res: Response) => {
    const { userId: createdBy, siteId } = (req as AuthRequest).authUser;
    const body = req.body as { title?: string; description?: string; dueDate?: string };

    if (!body.title || !body.title.trim()) {
      res.status(400).json({ message: "title gereklidir." });
      return;
    }

    const milestone = await prisma.constructionMilestone.create({
      data: {
        siteId,
        title: body.title.trim(),
        description: body.description ?? "",
        dueDate: body.dueDate ?? null,
        createdBy,
      },
    });

    await addAuditLog({
      siteId,
      action: "construction_milestone_created",
      performedBy: createdBy,
      note: `Kilometre taşı: ${milestone.title}`,
    });

    res.status(201).json(toConstructionMilestoneDto(milestone));
  },
);

router.patch(
  "/construction/milestones/:id",
  requireAuth,
  blockRoles("merchant", "resident", "security"),
  async (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const { siteId, userId } = (req as AuthRequest).authUser;
    const body = req.body as {
      title?: string; description?: string; dueDate?: string; status?: string;
    };

    const milestone = await prisma.constructionMilestone.findUnique({ where: { id } });
    if (!milestone || milestone.siteId !== siteId) {
      res.status(404).json({ message: "Kayıt bulunamadı." });
      return;
    }
    if (milestone.cancelledAt) {
      res.status(400).json({ message: "Bu kayıt iptal edilmiş, güncellenemez." });
      return;
    }
    if (body.status !== undefined && !MILESTONE_STATUSES.includes(body.status as (typeof MILESTONE_STATUSES)[number])) {
      res.status(400).json({ message: `status şu değerlerden biri olmalıdır: ${MILESTONE_STATUSES.join(", ")}` });
      return;
    }

    const updated = await prisma.constructionMilestone.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.status === "completed" ? { completedAt: new Date() } : {}),
      },
    });

    await addAuditLog({
      siteId,
      action: "construction_milestone_updated",
      performedBy: userId,
      note: `Kilometre taşı güncellendi: ${milestone.title}${body.status ? ` — durum: ${body.status}` : ""}`,
    });

    res.json(toConstructionMilestoneDto(updated));
  },
);

router.delete(
  "/construction/milestones/:id",
  requireAuth,
  blockRoles("merchant", "resident", "security"),
  async (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const { siteId, userId } = (req as AuthRequest).authUser;

    const milestone = await prisma.constructionMilestone.findUnique({ where: { id } });
    if (!milestone || milestone.siteId !== siteId) {
      res.status(404).json({ message: "Kayıt bulunamadı." });
      return;
    }
    if (milestone.cancelledAt) {
      res.status(400).json({ message: "Bu kayıt zaten silinmiş." });
      return;
    }

    const cancelled = await prisma.constructionMilestone.update({
      where: { id },
      data: { cancelledAt: new Date() },
    });

    await addAuditLog({
      siteId,
      action: "construction_milestone_cancelled",
      performedBy: userId,
      note: `Kilometre taşı iptal: ${milestone.title}`,
    });

    res.json(toConstructionMilestoneDto(cancelled));
  },
);

export default router;
