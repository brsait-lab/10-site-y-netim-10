/**
 * SitePhaseService — Site yaşam döngüsü faz yöneticisi
 *
 * Sorumluluklar:
 *   - site.phase okuma (Redis cache, 60s TTL)
 *   - Faz geçişi (advanceTo): DB güncelle → cache temizle → Socket.IO emit → audit log
 *   - Geçiş validasyonu: sales→construction→delivery→living (tek yön)
 *
 * v1: Yalnızca manuel geçiş (admin butonu → PATCH /sites/:id/phase)
 * v2: checkAutoAdvance() — milestone tamamlandığında veya scheduler tetiklendiğinde
 *
 * Kullanım:
 *   import { sitePhaseService } from "../services/SitePhaseService.js";
 *   const phase = await sitePhaseService.getPhase(siteId);
 *   await sitePhaseService.advanceTo(siteId, "construction", adminUserId);
 */

import { prisma } from "../lib/prisma.js";
import { cacheGet, cacheSet, cacheDel } from "../lib/cache.js";
import { addAuditLog } from "../lib/audit.js";
import { getIO } from "../lib/wsState.js";
import { logger } from "../lib/logger.js";

export type SitePhase = "sales" | "construction" | "delivery" | "living";

const VALID_PHASES: readonly SitePhase[] = ["sales", "construction", "delivery", "living"];

// Tek yön geçiş kuralları — geri alınamaz
const ALLOWED_TRANSITIONS: Record<SitePhase, SitePhase[]> = {
  sales:        ["construction"],
  construction: ["delivery"],
  delivery:     ["living"],
  living:       [],
};

const PHASE_CACHE_TTL = 60; // saniye
const PHASE_CACHE_KEY = (siteId: string) => `cache:site-phase:${siteId}`;

export class InvalidPhaseTransitionError extends Error {
  constructor(
    public readonly currentPhase: SitePhase,
    public readonly requestedPhase: SitePhase,
  ) {
    super(
      `"${currentPhase}" fazından "${requestedPhase}" fazına geçiş desteklenmiyor. ` +
      `İzin verilen geçişler: ${ALLOWED_TRANSITIONS[currentPhase].join(", ") || "yok (son faz)"}`,
    );
    this.name = "InvalidPhaseTransitionError";
  }
}

class SitePhaseService {
  /**
   * Sitenin mevcut fazını döner.
   * Redis cache'ten okur; yoksa DB'den çeker ve cache'e yazar.
   * Bilinmeyen faz değerleri "living" olarak döner (güvenli fallback).
   */
  async getPhase(siteId: string): Promise<SitePhase> {
    const key = PHASE_CACHE_KEY(siteId);
    const cached = await cacheGet<SitePhase>(key);
    if (cached && VALID_PHASES.includes(cached)) return cached;

    const site = await prisma.site.findUnique({
      where: { id: siteId },
      select: { phase: true },
    });

    const phase = (site?.phase as SitePhase | undefined) ?? "living";
    const safePhase: SitePhase = VALID_PHASES.includes(phase) ? phase : "living";

    await cacheSet(key, safePhase, PHASE_CACHE_TTL);
    return safePhase;
  }

  /**
   * Faz geçişi yapar.
   *
   * @param siteId   - Hedef site
   * @param newPhase - Geçilecek faz
   * @param adminId  - İşlemi yapan admin/kullanıcı ID
   * @param note     - Opsiyonel geçiş notu (audit log'a yazılır)
   *
   * @throws InvalidPhaseTransitionError — izin verilmeyen geçiş
   */
  async advanceTo(
    siteId: string,
    newPhase: SitePhase,
    adminId: string,
    note?: string,
  ): Promise<void> {
    if (!VALID_PHASES.includes(newPhase)) {
      throw new InvalidPhaseTransitionError("living", newPhase);
    }

    const currentPhase = await this.getPhase(siteId);
    const allowed = ALLOWED_TRANSITIONS[currentPhase];

    if (!allowed.includes(newPhase)) {
      throw new InvalidPhaseTransitionError(currentPhase, newPhase);
    }

    // 1. DB güncelle
    await prisma.site.update({
      where: { id: siteId },
      data: { phase: newPhase },
    });

    // 2. Cache temizle (phase + site detail cache)
    await this.invalidateCache(siteId);

    // 3. Socket.IO — bağlı tüm clientları anlık bilgilendir
    const io = getIO();
    if (io) {
      io.to(`site:${siteId}`).emit("site:phase_changed", {
        siteId,
        phase: newPhase,
        previousPhase: currentPhase,
        changedAt: new Date().toISOString(),
      });
    }

    // 4. Audit log
    await addAuditLog({
      siteId,
      action: `phase_advanced_to_${newPhase}`,
      performedBy: adminId,
      note: note ?? `Faz geçişi: ${currentPhase} → ${newPhase}`,
    });

    logger.info({ siteId, previousPhase: currentPhase, newPhase, adminId }, "[PHASE] Faz güncellendi");
  }

  /**
   * Site faz cache'ini temizler.
   * PATCH /sites/:id endpoint'i branding/template güncellemesinden sonra da çağırabilir.
   */
  async invalidateCache(siteId: string): Promise<void> {
    await cacheDel(PHASE_CACHE_KEY(siteId));
    // site detail cache'i de temizle (phase alanını içerir)
    const { cacheDelPattern } = await import("../lib/cache.js");
    await cacheDelPattern(`cache:site:${siteId}:*`);
    await cacheDel(`cache:site-contractor:${siteId}`);
  }
}

// Singleton export — tüm route dosyaları aynı instance'ı kullanır
export const sitePhaseService = new SitePhaseService();
