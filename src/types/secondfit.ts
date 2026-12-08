export type StandardSize = "XS" | "S" | "M" | "L" | "XL" | "2XL";

export type StretchLevel = "none" | "low" | "medium" | "high";

export type GarmentSilhouette =
  | "chore-jacket"
  | "knit-sweater"
  | "camp-shirt"
  | "linen-blazer"
  | "breton-tee"
  | "studio-vest";

export type GarmentPattern =
  | "solid-twill"
  | "cable-knit"
  | "botanical-weave"
  | "linen-slub"
  | "breton-stripe"
  | "velvet-sheen";

export interface CatalogItem {
  id: string;
  sku: string;
  title: string;
  era: string;
  brand: string;
  category: string;
  tagSize: StandardSize;
  measurements: {
    chestFlatCm: number;
    lengthCm: number;
    shoulderCm: number;
  };
  stretch: StretchLevel;
  fabric: string;
  condition: string;
  conditionNote: string;
  priceUsd: number;
  sustainability: {
    co2KgSaved: number;
    waterLitersSaved: number;
    sourceNote: string;
  };
  garmentImage: string;
  visual: {
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    pattern: GarmentPattern;
    silhouette: GarmentSilhouette;
  };
}

export type ModelPresetId = "petite" | "regular" | "curvy-plus" | "tall";

export interface ModelPreset {
  id: ModelPresetId;
  label: string;
  subtitle: string;
  heightCm: number;
  heightImperial: string;
  chestCm: number;
  usualSize: StandardSize;
  fitPreferenceDefault: FitPreference;
  imagePath: string;
  appearance: {
    skinTone: string;
    skinShadow: string;
    hairColor: string;
    baseTopColor: string;
    baseBottomColor: string;
    backdropColor: string;
    shoulderWidth: number; // SVG units around center x=240
    waistWidth: number;
    hipWidth: number;
    torsoTopY: number;
    torsoHeight: number;
    headRadius: number;
  };
}

export type FitPreference = "tailored" | "regular" | "relaxed";

export interface FitConfidenceResult {
  score: number; // 0-100
  label: string; // e.g., "Relaxed Fit"
  summary: string; // e.g., "Relaxed Fit — 88% Match"
  easeCm: number;
  garmentChestCircumferenceCm: number;
  userChestCm: number;
  effectiveModernSize: StandardSize;
  sizeDrift: {
    hasDrift: boolean;
    direction: "runs-small" | "runs-large" | "true-to-size";
    stepDelta: number; // positive = garment runs larger than tag, negative = runs smaller than tag
    headline: string;
    detail: string;
  };
  guidance: string;
}

export interface PreflightReport {
  status: "pass" | "warn" | "error";
  originalWidth: number;
  originalHeight: number;
  normalizedWidth: number;
  normalizedHeight: number;
  avgLuminance: number; // 0-255
  byteSize: number;
  messages: string[];
}

export type TryOnJobStatus = "queued" | "processing" | "succeeded" | "failed";

export interface TryOnTelemetry {
  mode: "mock" | "live";
  uploadMs: number;
  processingMs: number;
  totalMs: number;
  cacheHit: boolean;
  personImageReused: boolean;
  garmentImageReused: boolean;
  consentVerified: boolean;
  dailyLiveUsed?: number;
  dailyLiveLimit?: number;
}

export interface CreateTryOnResponse {
  jobId: string;
  status: TryOnJobStatus;
  resultUrl?: string;
  telemetry: TryOnTelemetry;
}

export interface PollTryOnResponse {
  jobId: string;
  status: TryOnJobStatus;
  resultUrl?: string;
  error?: string;
  telemetry: TryOnTelemetry;
}
