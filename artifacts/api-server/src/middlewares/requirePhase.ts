/**
 * requirePhase(...allowedPhases) — Express middleware
 *
 * Site.phase değerini kontrol eder. İzin verilen fazlardan biri değilse 403 döner.
 * SitePhaseService üzerinden Redis-cached phase okunur (60s TTL).
 *
 * Kullanım:
 *   router.post("/construction/updates",
 *     requireAuth,
 *     requirePhase("construction"),
 *     handler
 *   );
 *
 *   router.get("/delivery/files",
 *     requireAuth,
 *     requirePhase("delivery", "living"),
 *     handler
 *   );
 *
 * Ön koşul: requireAuth'tan sonra kullanılmalıdır.
 */

import { Request, Response, NextFunction } from "express";
import { AuthRequest } from "./requireAuth.js";
import { sitePhaseService, SitePhase } from "../services/SitePhaseService.js";

export function requirePhase(...allowedPhases: SitePhase[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const { siteId } = (req as AuthRequest).authUser;

    const currentPhase = await sitePhaseService.getPhase(siteId);

    if (!allowedPhases.includes(currentPhase)) {
      res.status(403).json({
        message: "Bu özellik mevcut site fazında kullanılamaz.",
        currentPhase,
        allowedPhases,
      });
      return;
    }

    next();
  };
}
