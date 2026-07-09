/**
 * Delivery API — hand-written wrapper (Sprint 2 / Görev 2-A)
 * Bkz. construction-extra.ts başlığındaki not — bu dosya da codegen ürünü değildir.
 */
import { customFetch } from "../custom-fetch";

export type DeliveryFileStatus = "pending" | "signed" | "disputed";

export interface DeliveryFileDto {
  id: string;
  siteId: string;
  unitKey: string;
  userId: string | null;
  status: DeliveryFileStatus;
  signedAt: string | null;
  signerIp: string | null;
  notes: string | null;
  fileUrl: string | null;
  createdAt: string;
}

export interface DeliveryFilesResponse {
  files: DeliveryFileDto[];
  summary: { total: number; signed: number; pending: number; disputed: number };
}

export interface BulkCreateDeliveryFilesRequest {
  unitKeys?: string[];
}

export interface BulkCreateDeliveryFilesResponse {
  created: number;
  reactivated: number;
  skipped: number;
  unitKeys?: string[];
  message?: string;
}

export interface SignDeliveryFileRequest {
  notes?: string;
  fileUrl?: string;
}

export interface UpdateDeliveryFileRequest {
  status?: DeliveryFileStatus;
  notes?: string;
  fileUrl?: string;
  userId?: string;
}

export const getDeliveryFiles = async (
  params?: { status?: DeliveryFileStatus },
  options?: RequestInit,
): Promise<DeliveryFilesResponse> => {
  const entries = Object.entries(params ?? {}).filter(([, v]) => v) as [string, string][];
  const qs = entries.length ? `?${new URLSearchParams(entries).toString()}` : "";
  return customFetch<DeliveryFilesResponse>(`/api/delivery/files${qs}`, options);
};

export const getDeliveryFile = async (
  unitKey: string,
  options?: RequestInit,
): Promise<DeliveryFileDto> =>
  customFetch<DeliveryFileDto>(`/api/delivery/files/${encodeURIComponent(unitKey)}`, options);

export const bulkCreateDeliveryFiles = async (
  data: BulkCreateDeliveryFilesRequest,
  options?: RequestInit,
): Promise<BulkCreateDeliveryFilesResponse> =>
  customFetch<BulkCreateDeliveryFilesResponse>(`/api/delivery/files/bulk`, {
    method: "POST", body: JSON.stringify(data), ...options,
  });

export const signDeliveryFile = async (
  unitKey: string,
  data: SignDeliveryFileRequest,
  options?: RequestInit,
): Promise<DeliveryFileDto> =>
  customFetch<DeliveryFileDto>(`/api/delivery/files/${encodeURIComponent(unitKey)}/sign`, {
    method: "PATCH", body: JSON.stringify(data), ...options,
  });

export const updateDeliveryFile = async (
  unitKey: string,
  data: UpdateDeliveryFileRequest,
  options?: RequestInit,
): Promise<DeliveryFileDto> =>
  customFetch<DeliveryFileDto>(`/api/delivery/files/${encodeURIComponent(unitKey)}`, {
    method: "PATCH", body: JSON.stringify(data), ...options,
  });

export const deleteDeliveryFile = async (
  unitKey: string,
  options?: RequestInit,
): Promise<{ message: string }> =>
  customFetch<{ message: string }>(`/api/delivery/files/${encodeURIComponent(unitKey)}`, {
    method: "DELETE", ...options,
  });
