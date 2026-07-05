/**
 * requireContractorSite() — Express middleware
 *
 * Contractor rolündeki kullanıcıların yalnızca kendi sitelerine erişmesini sağlar.
 * Site.contractorId === authUser.userId kontrolü yapar.
 *
 * Admin ve diğer roller bu middleware'den etkilenmez — geçiş izni verilir.
 *
 * v1 kısıtı: Contractor tek site yönetir (User.siteId ile bağlı).
 * v2'de ContractorSite join tablosu eklenerek çoklu site desteği sağlanır.
 *
 * Kullanım:
 *   router.get("/construction/updates",
 *     requireAuth,
 *     requireContractorSite(),
 *     handler
 *   );
 *
 * Ön koşul: requireAuth'tan sonra kullanılmalıdır.
 */

import { Request, Response, NextFunction } from "express";
import { AuthRequest } from "./requireAuth.js";
import { prisma } from "../lib/prisma.js";
import { cacheGet, cacheSet } from "../lib/cache.js";

async function getSiteContractorId(siteId: string): Promise<string | null> {
  const cacheKey = `cache:site-contractor:${siteId}`;
  const cached = await cacheGet<string | null>(cacheKey);
  if (cached !== undefined) return cached;

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { contractorId: true },
  });

  const contractorId = site?.contractorId ?? null;
  await cacheSet(cacheKey, contractorId, 300);
  return contractorId;
}

export function requireContractorSite() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { role, userId, siteId } = (req as AuthRequest).authUser;

    // Contractor olmayan roller (admin, resident, vb.) için kontrol gerekmez
    if (role !== "contractor") {
      next();
      return;
    }

    const contractorId = await getSiteContractorId(siteId);

    if (contractorId !== userId) {
      res.status(403).json({
        message: "Bu siteye erişim yetkiniz bulunmuyor.",
      });
      return;
    }

    next();
  };
}
