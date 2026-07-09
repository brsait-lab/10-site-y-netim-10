/**
 * Construction API — hand-written wrapper (Sprint 2 / Görev 2-A)
 *
 * `construction` ve `delivery` endpoint'leri henüz OpenAPI spec'ine dahil
 * edilmedi; bu dosya orval codegen ürünü DEĞİLDİR ve elle yazılmıştır.
 * `generated/` klasöründe tutulur çünkü `payments-extra.ts` ile aynı
 * yerleşim konvansiyonunu takip eder (bkz. index.ts barrel export).
 *
 * Spec resmi olarak eklendiğinde bu dosya kaldırılıp codegen çıktısıyla
 * değiştirilebilir — tüketici tarafındaki import yolları (index.ts barrel)
 * değişmeyeceği için mobile/web kodunda kırılma olmaz.
 */
import { customFetch } from "../custom-fetch";

// ── Media ─────────────────────────────────────────────────────────────────
export interface MediaItemDto {
  type: "image" | "video";
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  durationSecs?: number;
}

// ── ConstructionUpdate ───────────────────────────────────────────────────
export interface ConstructionUpdateDto {
  id: string;
  siteId: string;
  authorId: string;
  title: string;
  body: string;
  week: number;
  photoUrls: string[];
  mediaItems: MediaItemDto[];
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
}

export interface ConstructionUpdatesResponse {
  updates: ConstructionUpdateDto[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface CreateConstructionUpdateRequest {
  title: string;
  body: string;
  week: number;
  photoUrls?: string[];
  mediaItems?: MediaItemDto[];
  isPublished?: boolean;
}

export interface UpdateConstructionUpdateRequest {
  title?: string;
  body?: string;
  photoUrls?: string[];
  mediaItems?: MediaItemDto[];
  isPublished?: boolean;
}

// ── ConstructionMilestone ────────────────────────────────────────────────
export interface ConstructionMilestoneDto {
  id: string;
  siteId: string;
  title: string;
  isCompleted: boolean;
  completedAt: string | null;
  order: number;
  createdAt: string;
}

export interface CreateConstructionMilestoneRequest {
  title: string;
  order?: number;
}

export interface UpdateConstructionMilestoneRequest {
  title?: string;
  isCompleted?: boolean;
  order?: number;
}

// ── Progress ──────────────────────────────────────────────────────────────
export interface ConstructionProgressDto {
  progressPercent: number;
  completedMilestones: number;
  totalMilestones: number;
  milestones: Pick<ConstructionMilestoneDto, "id" | "title" | "isCompleted" | "completedAt" | "order">[];
  latestUpdate: Pick<ConstructionUpdateDto, "id" | "title" | "week" | "publishedAt"> | null;
}

export const getConstructionProgress = async (
  options?: RequestInit,
): Promise<ConstructionProgressDto> =>
  customFetch<ConstructionProgressDto>(`/api/construction/progress`, options);

export const getConstructionUpdates = async (
  params?: { page?: number; limit?: number },
  options?: RequestInit,
): Promise<ConstructionUpdatesResponse> => {
  const entries = Object.entries(params ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => [k, String(v)]) as [string, string][];
  const qs = entries.length ? `?${new URLSearchParams(entries).toString()}` : "";
  return customFetch<ConstructionUpdatesResponse>(`/api/construction/updates${qs}`, options);
};

export const createConstructionUpdate = async (
  data: CreateConstructionUpdateRequest,
  options?: RequestInit,
): Promise<ConstructionUpdateDto> =>
  customFetch<ConstructionUpdateDto>(`/api/construction/updates`, {
    method: "POST", body: JSON.stringify(data), ...options,
  });

export const updateConstructionUpdate = async (
  id: string,
  data: UpdateConstructionUpdateRequest,
  options?: RequestInit,
): Promise<ConstructionUpdateDto> =>
  customFetch<ConstructionUpdateDto>(`/api/construction/updates/${id}`, {
    method: "PATCH", body: JSON.stringify(data), ...options,
  });

export const deleteConstructionUpdate = async (
  id: string,
  options?: RequestInit,
): Promise<{ message: string }> =>
  customFetch<{ message: string }>(`/api/construction/updates/${id}`, { method: "DELETE", ...options });

export const getConstructionMilestones = async (
  options?: RequestInit,
): Promise<ConstructionMilestoneDto[]> =>
  customFetch<ConstructionMilestoneDto[]>(`/api/construction/milestones`, options);

export const createConstructionMilestone = async (
  data: CreateConstructionMilestoneRequest,
  options?: RequestInit,
): Promise<ConstructionMilestoneDto> =>
  customFetch<ConstructionMilestoneDto>(`/api/construction/milestones`, {
    method: "POST", body: JSON.stringify(data), ...options,
  });

export const updateConstructionMilestone = async (
  id: string,
  data: UpdateConstructionMilestoneRequest,
  options?: RequestInit,
): Promise<ConstructionMilestoneDto> =>
  customFetch<ConstructionMilestoneDto>(`/api/construction/milestones/${id}`, {
    method: "PATCH", body: JSON.stringify(data), ...options,
  });

export const deleteConstructionMilestone = async (
  id: string,
  options?: RequestInit,
): Promise<{ message: string }> =>
  customFetch<{ message: string }>(`/api/construction/milestones/${id}`, { method: "DELETE", ...options });
