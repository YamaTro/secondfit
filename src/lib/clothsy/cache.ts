import crypto from "crypto";
import type { ClothsyMode, UploadRole } from "./types";
import type { TryOnTelemetry } from "@/types/secondfit";

interface CachedImageEntry {
  imageId: string;
  createdAt: number;
  expiresAt: number;
}

interface CachedResultEntry {
  jobId: string;
  resultUrl: string;
  createdAt: number;
  expiresAt: number;
}

export interface JobRecord {
  jobId: string;
  mode: ClothsyMode;
  personHash: string;
  garmentHash: string;
  createdAt: number;
  uploadMs: number;
  personImageReused: boolean;
  garmentImageReused: boolean;
  consentVerified: boolean;
  cacheHit: boolean;
  completedAt?: number;
  resultUrl?: string;
  dailyLiveUsed?: number;
  dailyLiveLimit?: number;
}

const TTL_24H_MS = 24 * 60 * 60 * 1000;

interface GlobalCacheStore {
  imageIdCache: Map<string, CachedImageEntry>;
  resultCache: Map<string, CachedResultEntry>;
  jobs: Map<string, JobRecord>;
}

const globalForCache = globalThis as unknown as {
  __secondfitCacheStore?: GlobalCacheStore;
};

function getStore(): GlobalCacheStore {
  if (!globalForCache.__secondfitCacheStore) {
    globalForCache.__secondfitCacheStore = {
      imageIdCache: new Map(),
      resultCache: new Map(),
      jobs: new Map(),
    };
  }
  return globalForCache.__secondfitCacheStore;
}

export function sha256Buffer(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function getCachedImageId(
  mode: ClothsyMode,
  role: UploadRole,
  hash: string
): string | null {
  const store = getStore();
  const key = `${mode}:${role}:${hash}`;
  const entry = store.imageIdCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.imageIdCache.delete(key);
    return null;
  }
  return entry.imageId;
}

export function setCachedImageId(
  mode: ClothsyMode,
  role: UploadRole,
  hash: string,
  imageId: string
): void {
  const store = getStore();
  const key = `${mode}:${role}:${hash}`;
  const now = Date.now();
  store.imageIdCache.set(key, {
    imageId,
    createdAt: now,
    expiresAt: now + TTL_24H_MS,
  });
}

export function getCachedTryOnResult(
  mode: ClothsyMode,
  personHash: string,
  garmentHash: string
): CachedResultEntry | null {
  const store = getStore();
  const key = `${mode}:${personHash}:${garmentHash}`;
  const entry = store.resultCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.resultCache.delete(key);
    return null;
  }
  return entry;
}

export function setCachedTryOnResult(
  mode: ClothsyMode,
  personHash: string,
  garmentHash: string,
  jobId: string,
  resultUrl: string
): void {
  const store = getStore();
  const key = `${mode}:${personHash}:${garmentHash}`;
  const now = Date.now();
  store.resultCache.set(key, {
    jobId,
    resultUrl,
    createdAt: now,
    expiresAt: now + TTL_24H_MS,
  });
}

export function saveJobRecord(record: JobRecord): void {
  getStore().jobs.set(record.jobId, record);
}

export function getJobRecord(jobId: string): JobRecord | undefined {
  return getStore().jobs.get(jobId);
}

export function buildTelemetry(record: JobRecord): TryOnTelemetry {
  const now = record.completedAt ?? Date.now();
  const processingMs = record.cacheHit
    ? 0
    : Math.max(0, now - record.createdAt - record.uploadMs);
  const totalMs = record.cacheHit
    ? Math.max(1, now - record.createdAt)
    : Math.max(record.uploadMs, now - record.createdAt);

  return {
    mode: record.mode,
    uploadMs: record.uploadMs,
    processingMs,
    totalMs,
    cacheHit: record.cacheHit,
    personImageReused: record.personImageReused,
    garmentImageReused: record.garmentImageReused,
    consentVerified: record.consentVerified,
    dailyLiveUsed: record.dailyLiveUsed,
    dailyLiveLimit: record.dailyLiveLimit,
  };
}
