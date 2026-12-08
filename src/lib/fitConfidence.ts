import type {
  CatalogItem,
  FitConfidenceResult,
  FitPreference,
  StandardSize,
  StretchLevel,
} from "@/types/secondfit";

const SIZE_ORDER: StandardSize[] = ["XS", "S", "M", "L", "XL", "2XL"];

// Modern body chest circumferences (cm) for user size input fallback
export const BODY_CHEST_BY_SIZE_CM: Record<StandardSize, number> = {
  XS: 82,
  S: 89,
  M: 96,
  L: 104,
  XL: 112,
  "2XL": 122,
};

// Modern garment flat chest (cm) benchmarks by category group
const MODERN_GARMENT_FLAT_TOPS_CM: Record<StandardSize, number> = {
  XS: 43,
  S: 47,
  M: 51,
  L: 55,
  XL: 59,
  "2XL": 64,
};

const MODERN_GARMENT_FLAT_OUTERWEAR_CM: Record<StandardSize, number> = {
  XS: 46,
  S: 50,
  M: 54,
  L: 58,
  XL: 62,
  "2XL": 67,
};

const STRETCH_FORGIVENESS_CM: Record<StretchLevel, number> = {
  none: 0,
  low: 3,
  medium: 6,
  high: 10,
};

function isOuterLayer(category: string): boolean {
  const lower = category.toLowerCase();
  return (
    lower.includes("outerwear") ||
    lower.includes("tailoring") ||
    lower.includes("layering") ||
    lower.includes("jacket") ||
    lower.includes("blazer")
  );
}

function inferEffectiveModernSize(item: CatalogItem): StandardSize {
  const table = isOuterLayer(item.category)
    ? MODERN_GARMENT_FLAT_OUTERWEAR_CM
    : MODERN_GARMENT_FLAT_TOPS_CM;

  let closest: StandardSize = "M";
  let smallestDiff = Infinity;

  for (const size of SIZE_ORDER) {
    const diff = Math.abs(item.measurements.chestFlatCm - table[size]);
    if (diff < smallestDiff) {
      smallestDiff = diff;
      closest = size;
    }
  }
  return closest;
}

export function computeFitConfidence(params: {
  item: CatalogItem;
  userChestCm: number;
  fitPreference?: FitPreference;
}): FitConfidenceResult {
  const { item, userChestCm, fitPreference = "regular" } = params;

  const garmentChestCircumferenceCm = item.measurements.chestFlatCm * 2;
  const easeCm = garmentChestCircumferenceCm - userChestCm;
  const stretchForgiveness = STRETCH_FORGIVENESS_CM[item.stretch];

  // Target ideal ease depends on garment layer + user fit preference
  const baseIdealEase = isOuterLayer(item.category) ? 13 : 9;
  const preferenceOffset =
    fitPreference === "tailored" ? -3 : fitPreference === "relaxed" ? 5 : 0;
  const targetEase = baseIdealEase + preferenceOffset;

  // Compute fit label from actual ease + stretch tolerance
  let label: string;
  if (easeCm + stretchForgiveness < 2) {
    label = "Too Tight";
  } else if (easeCm < 5) {
    label = item.stretch === "medium" || item.stretch === "high"
      ? "Snug Knit Fit"
      : "Tailored / Snug Fit";
  } else if (easeCm <= 12) {
    label = "True Modern Fit";
  } else if (easeCm <= 20) {
    label = "Relaxed Fit";
  } else {
    label = "Oversized Drape";
  }

  // Deterministic match score (0-98)
  const deltaFromTarget = easeCm - targetEase;
  let penalty: number;
  if (deltaFromTarget < 0) {
    // Tightness penalizes faster unless fabric stretches
    const effectiveShortfall = Math.max(0, Math.abs(deltaFromTarget) - stretchForgiveness * 0.6);
    penalty = effectiveShortfall * 3.4;
    if (easeCm + stretchForgiveness < 2) {
      penalty += 22;
    }
  } else {
    // Extra room penalizes gently (people often enjoy relaxed vintage drape)
    penalty = deltaFromTarget * 1.45;
  }

  const rawScore = Math.round(Math.max(18, Math.min(97, 97 - penalty)));

  // Vintage Size Drift analysis: compare garment tagSize vs flat-measured modern size
  const effectiveModernSize = inferEffectiveModernSize(item);
  const tagIdx = SIZE_ORDER.indexOf(item.tagSize);
  const effectiveIdx = SIZE_ORDER.indexOf(effectiveModernSize);
  const stepDelta = effectiveIdx - tagIdx; // negative = runs smaller than tag; positive = runs larger

  let sizeDrift: FitConfidenceResult["sizeDrift"];
  if (stepDelta < 0) {
    const steps = Math.abs(stepDelta);
    sizeDrift = {
      hasDrift: true,
      direction: "runs-small",
      stepDelta,
      headline: `Vintage Size Drift — Runs ${steps} ${steps === 1 ? "size" : "sizes"} smaller than tag`,
      detail: `Tagged "${item.tagSize}", but its ${item.measurements.chestFlatCm} cm flat chest (${garmentChestCircumferenceCm} cm circumference) measures like a modern "${effectiveModernSize}" in ${item.category.toLowerCase()}.`,
    };
  } else if (stepDelta > 0) {
    const steps = Math.abs(stepDelta);
    sizeDrift = {
      hasDrift: true,
      direction: "runs-large",
      stepDelta,
      headline: `Vintage Size Drift — Runs ${steps} ${steps === 1 ? "size" : "sizes"} larger than tag`,
      detail: `Tagged "${item.tagSize}", but its generous ${item.measurements.chestFlatCm} cm flat chest (${garmentChestCircumferenceCm} cm circumference) measures like a modern "${effectiveModernSize}".`,
    };
  } else {
    sizeDrift = {
      hasDrift: false,
      direction: "true-to-size",
      stepDelta: 0,
      headline: `True to Modern ${item.tagSize}`,
      detail: `Flat chest (${item.measurements.chestFlatCm} cm) aligns with contemporary "${item.tagSize}" grading.`,
    };
  }

  // Actionable plain-English guidance
  let guidance: string;
  if (easeCm + stretchForgiveness < 2) {
    guidance = `Garment chest (${garmentChestCircumferenceCm} cm) leaves ${easeCm >= 0 ? `+${easeCm}` : easeCm} cm over your ${userChestCm} cm chest with ${item.stretch} stretch—likely restrictive when closed.`;
  } else if (easeCm < 5) {
    guidance = `Close body-skimming silhouette (+${easeCm} cm ease). Best worn over a thin base layer; ${item.stretch === "none" ? "non-stretch weave will not give." : `${item.stretch} stretch adds comfort.`}`;
  } else if (easeCm <= 12) {
    guidance = `Balanced +${easeCm} cm wearing ease over your ${userChestCm} cm chest—clean shoulder line with comfortable room for everyday layering.`;
  } else if (easeCm <= 20) {
    guidance = `Easy +${easeCm} cm wearing ease creates an editorial relaxed drape over your ${userChestCm} cm chest without overwhelming the frame.`;
  } else {
    guidance = `Generous +${easeCm} cm ease produces a pronounced oversized silhouette. Great styled open or layered over heavy knitwear.`;
  }

  return {
    score: rawScore,
    label,
    summary: `${label} — ${rawScore}% Match`,
    easeCm,
    garmentChestCircumferenceCm,
    userChestCm,
    effectiveModernSize,
    sizeDrift,
    guidance,
  };
}
