/**
 * requireFeature(feature) — Express middleware
 *
 * Sitenin aktif abonelik planında verilen özelliğin tanımlı olup olmadığını kontrol eder.
 * Plan.features String[] alanından okur.
 *
 * v1'de plan yoksa veya features boşsa geçişe izin verir (free-tier uyumlu).
 * Ücretli özellikleri kilitlemek için requireActiveSubscription() ile birlikte kullanın.
 *
 * Kullanım:
 *   router.post("/construction/updates",
 *     requireAuth,
 *     requireFeature("construction"),
 *     handler
 *   );
 *
 * Gelecekte eklenecek feature adları:
 *   "construction", "delivery", "branding", "template",
 *   "iot", "ai_analytics", "kvkk", "reservation", "maintenance"
 *
 * Ön koşul: requireAuth'tan sonra kullanılmalıdır.
 */

import { Request, Response, NextFunction } from "express";
import { AuthRequest } from "./requireAuth.js";
import { prisma } from "../lib/prisma.js";
import { cacheGet, cacheSet } from "../lib/cache.js";

async function getPlanFeatures(siteId: string): Promise<string[]> {
  const cacheKey = `cache:plan-features:${siteId}`;
  const cached = await cacheGet<string[]>(cacheKey);
  if (cached !== null) return cached;

  const subscription = await prisma.subscription.findFirst({
    where: { siteId, status: { in: ["active", "trialing"] } },
    orderBy: { createdAt: "desc" },
    include: { plan: { select: { features: true } } },
  });

  const features = subscription?.plan.features ?? [];
  await cacheSet(cacheKey, features, 120);
  return features;
}

export function requireFeature(feature: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { siteId } = (req as AuthRequest).authUser;
    const features = await getPlanFeatures(siteId);

    // Boş features listesi = kısıtlama yok (free-tier veya plan tanımlı değil)
    if (features.length === 0 || features.includes(feature)) {
      next();
      return;
    }

    res.status(403).json({
      message: `"${feature}" özelliği mevcut planınızda bulunmuyor.`,
      requiredFeature: feature,
    });
  };
}
