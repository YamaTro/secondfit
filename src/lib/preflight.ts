import type { PreflightReport } from "@/types/secondfit";

const MAX_DIMENSION = 1024;
const JPEG_QUALITY = 0.86;
const LOW_RES_MIN_SIDE = 380;
const LOW_RES_MAX_SIDE = 520;
const DARK_LUMINANCE_THRESHOLD = 55;
const BRIGHT_LUMINANCE_THRESHOLD = 238;

export interface PreflightResult {
  normalizedDataUrl: string;
  report: PreflightReport;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image file."));
    img.src = src;
  });
}

export async function runCanvasPreflight(file: File): Promise<PreflightResult> {
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
    throw new Error("Please upload a JPEG, PNG, or WebP photo.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const originalWidth = img.naturalWidth || img.width;
    const originalHeight = img.naturalHeight || img.height;

    if (originalWidth < 64 || originalHeight < 64) {
      throw new Error("Image is too small to process (minimum 64×64 px).");
    }

    // Scale down proportionally to MAX_DIMENSION while never upscaling
    const scale = Math.min(1, MAX_DIMENSION / Math.max(originalWidth, originalHeight));
    const normalizedWidth = Math.max(1, Math.round(originalWidth * scale));
    const normalizedHeight = Math.max(1, Math.round(originalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = normalizedWidth;
    canvas.height = normalizedHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable in this browser.");
    }

    // Fill warm neutral backdrop in case of transparent PNG
    ctx.fillStyle = "#F4EFE7";
    ctx.fillRect(0, 0, normalizedWidth, normalizedHeight);
    ctx.drawImage(img, 0, 0, normalizedWidth, normalizedHeight);

    // Compute average perceptual luminance on sampled pixels
    const sampleSize = 96;
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = sampleSize;
    sampleCanvas.height = sampleSize;
    const sampleCtx = sampleCanvas.getContext("2d");
    let avgLuminance = 140;

    if (sampleCtx) {
      sampleCtx.drawImage(canvas, 0, 0, sampleSize, sampleSize);
      const { data } = sampleCtx.getImageData(0, 0, sampleSize, sampleSize);
      let sum = 0;
      const pixelCount = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      avgLuminance = Math.round(sum / Math.max(1, pixelCount));
    }

    const normalizedDataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    const approxByteSize = Math.round((normalizedDataUrl.length * 3) / 4);

    const messages: string[] = [];
    let hasWarning = false;

    if (
      Math.min(originalWidth, originalHeight) < LOW_RES_MIN_SIDE ||
      Math.max(originalWidth, originalHeight) < LOW_RES_MAX_SIDE
    ) {
      hasWarning = true;
      messages.push(
        `Low resolution (${originalWidth}×${originalHeight}px). Try-on accuracy is best above 520px on the longest side.`
      );
    }

    if (avgLuminance < DARK_LUMINANCE_THRESHOLD) {
      hasWarning = true;
      messages.push(
        `Photo appears quite dark (avg luminance ${avgLuminance}/255). Even frontal daylight improves garment drape.`
      );
    } else if (avgLuminance > BRIGHT_LUMINANCE_THRESHOLD) {
      hasWarning = true;
      messages.push(
        `Photo appears overexposed (avg luminance ${avgLuminance}/255). Soft indoor lighting preserves body contours.`
      );
    }

    if (!hasWarning) {
      messages.push(
        `Passed quality check: normalized to ${normalizedWidth}×${normalizedHeight}px JPEG (${Math.round(
          approxByteSize / 1024
        )} KB), balanced lighting (${avgLuminance}/255).`
      );
    }

    return {
      normalizedDataUrl,
      report: {
        status: hasWarning ? "warn" : "pass",
        originalWidth,
        originalHeight,
        normalizedWidth,
        normalizedHeight,
        avgLuminance,
        byteSize: approxByteSize,
        messages,
      },
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function rasterizeAssetToJpegDataUrl(
  assetUrl: string
): Promise<string | undefined> {
  try {
    const img = await loadImage(assetUrl);
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 640;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.fillStyle = "#F4EFE7";
    ctx.fillRect(0, 0, 480, 640);
    ctx.drawImage(img, 0, 0, 480, 640);
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return undefined;
  }
}
