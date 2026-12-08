import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import catalogData from "@/data/catalog.json";
import { getModelPresetById } from "@/data/models";
import {
  buildTelemetry,
  checkAndReserveDailyLiveCredit,
  checkPerIpRateLimit,
  getCachedImageId,
  getCachedTryOnResult,
  getDailyLiveUsage,
  getTryOnProvider,
  refundDailyLiveCredit,
  saveJobRecord,
  setCachedImageId,
  sha256Buffer,
} from "@/lib/clothsy";
import type { CatalogItem, CreateTryOnResponse } from "@/types/secondfit";

export const runtime = "nodejs";

const CATALOG = catalogData as CatalogItem[];
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MB decoded safety cap

interface TryOnRequestBody {
  garmentId?: unknown;
  presetId?: unknown;
  personImageDataUrl?: unknown;
  consent?: unknown;
}

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    return xff.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") ?? "local";
}

function parseDataUrl(
  dataUrl: string
): { buffer: Buffer; mimeType: string } | null {
  const match = dataUrl.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/
  );
  if (!match) return null;
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const base64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    return null;
  }
  return { buffer, mimeType };
}

async function readPublicAsset(relativePath: string): Promise<{
  buffer: Buffer;
  mimeType: string;
}> {
  const cleanRel = relativePath.replace(/^\/+/, "");
  const publicRoot = path.join(process.cwd(), "public");
  const resolved = path.resolve(publicRoot, cleanRel);
  if (!resolved.startsWith(publicRoot + path.sep)) {
    throw new Error("Invalid asset path.");
  }
  const buffer = await fs.readFile(resolved);
  const ext = path.extname(resolved).toLowerCase();
  const mimeType =
    ext === ".png"
      ? "image/png"
      : ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
      ? "image/webp"
      : "image/svg+xml";
  return { buffer, mimeType };
}

// Clothsy's /images endpoint only accepts raster images (JPEG/PNG/WebP).
// Our catalog art ships as SVG, so in live mode prefer the pre-rasterized
// PNG sibling (public/<dir>/png/<name>.png, generated with sharp at 480x640)
// when one exists; otherwise fall back to the original asset.
async function readLiveAsset(relativePath: string): Promise<{
  buffer: Buffer;
  mimeType: string;
}> {
  if (relativePath.toLowerCase().endsWith(".svg")) {
    const dir = path.posix.dirname(relativePath);
    const base = path.posix.basename(relativePath, ".svg");
    const pngPath = `${dir}/png/${base}.png`;
    const publicRoot = path.join(process.cwd(), "public");
    const resolved = path.resolve(publicRoot, pngPath.replace(/^\/+/, ""));
    if (resolved.startsWith(publicRoot + path.sep)) {
      try {
        await fs.access(resolved);
        return readPublicAsset(pngPath);
      } catch {
        // No rasterized sibling: fall through to the original asset.
      }
    }
  }
  return readPublicAsset(relativePath);
}

export async function POST(req: NextRequest) {
  const requestStart = Date.now();
  let body: TryOnRequestBody;

  try {
    body = (await req.json()) as TryOnRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  // Mandatory server-side 18+ adult consent gate
  if (body.consent !== true) {
    return NextResponse.json(
      {
        error:
          "Explicit adult (18+) consent is required. Set consent: true after confirming the subject is an adult who has consented to virtual try-on.",
      },
      { status: 400 }
    );
  }

  const garmentId = typeof body.garmentId === "string" ? body.garmentId : "";
  const item = CATALOG.find((c) => c.id === garmentId);
  if (!item) {
    return NextResponse.json(
      { error: "Selected garment was not found in the catalog." },
      { status: 400 }
    );
  }

  const presetId =
    typeof body.presetId === "string" && body.presetId.trim().length > 0
      ? body.presetId.trim()
      : undefined;
  const personImageDataUrl =
    typeof body.personImageDataUrl === "string" &&
    body.personImageDataUrl.trim().length > 0
      ? body.personImageDataUrl.trim()
      : undefined;

  if (!presetId && !personImageDataUrl) {
    return NextResponse.json(
      { error: "Select an adult model preset or upload a normalized photo." },
      { status: 400 }
    );
  }

  const provider = getTryOnProvider();
  const mode = provider.mode;

  // Resolve person buffer & mimeType
  let personBuffer: Buffer;
  let personMime: string;
  let resolvedPresetId: string | undefined;

  if (personImageDataUrl && !presetId) {
    const parsed = parseDataUrl(personImageDataUrl);
    if (!parsed) {
      return NextResponse.json(
        {
          error:
            "Uploaded photo must be a valid JPEG, PNG, or WebP image under 6 MB.",
        },
        { status: 400 }
      );
    }
    personBuffer = parsed.buffer;
    personMime = parsed.mimeType;
  } else {
    const preset = presetId ? getModelPresetById(presetId) : undefined;
    if (!preset) {
      return NextResponse.json(
        { error: "Unknown model preset selected." },
        { status: 400 }
      );
    }
    resolvedPresetId = preset.id;
    // In live mode, if the client also supplied a rasterized JPEG of the preset, prefer it for Clothsy VTON
    if (mode === "live" && personImageDataUrl) {
      const parsed = parseDataUrl(personImageDataUrl);
      if (parsed) {
        personBuffer = parsed.buffer;
        personMime = parsed.mimeType;
      } else {
        const asset = await readLiveAsset(preset.imagePath);
        personBuffer = asset.buffer;
        personMime = asset.mimeType;
      }
    } else {
      const asset =
        mode === "live"
          ? await readLiveAsset(preset.imagePath)
          : await readPublicAsset(preset.imagePath);
      personBuffer = asset.buffer;
      personMime = asset.mimeType;
    }
  }

  // Load garment asset buffer (rasterized PNG in live mode; SVG in mock mode)
  const garmentAsset =
    mode === "live"
      ? await readLiveAsset(item.garmentImage)
      : await readPublicAsset(item.garmentImage);
  const garmentBuffer = garmentAsset.buffer;
  const garmentMime = garmentAsset.mimeType;

  // SHA-256 content hashes for caching & image-ID reuse
  const personHash = sha256Buffer(personBuffer);
  const garmentHash = sha256Buffer(garmentBuffer);

  // 1. Check (personHash, garmentHash) result cache first -> 0 credits, instant return
  const cachedResult = getCachedTryOnResult(mode, personHash, garmentHash);
  if (cachedResult) {
    const liveUsage = mode === "live" ? getDailyLiveUsage() : undefined;
    const record = {
      jobId: cachedResult.jobId,
      mode,
      personHash,
      garmentHash,
      createdAt: requestStart,
      completedAt: Date.now(),
      uploadMs: 0,
      personImageReused: true,
      garmentImageReused: true,
      consentVerified: true,
      cacheHit: true,
      resultUrl: cachedResult.resultUrl,
      dailyLiveUsed: liveUsage?.used,
      dailyLiveLimit: liveUsage?.limit,
    };
    saveJobRecord(record);

    const payload: CreateTryOnResponse = {
      jobId: cachedResult.jobId,
      status: "succeeded",
      resultUrl: cachedResult.resultUrl,
      telemetry: buildTelemetry(record),
    };
    return NextResponse.json(payload, { status: 200 });
  }

  // 2. Per-IP sliding-window rate limit
  const clientIp = getClientIp(req);
  const rate = checkPerIpRateLimit(clientIp, mode);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit reached. Please wait ${rate.retryAfterSec}s before running another try-on.`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSec ?? 60),
        },
      }
    );
  }

  // 3. Daily live credit cap (enforced in live mode only)
  let dailyLiveUsed: number | undefined;
  let dailyLiveLimit: number | undefined;
  let reservedLiveCredit = false;

  if (mode === "live") {
    const cap = checkAndReserveDailyLiveCredit();
    dailyLiveUsed = cap.used;
    dailyLiveLimit = cap.limit;
    if (!cap.allowed) {
      return NextResponse.json(
        {
          error: `Daily live try-on limit reached (${cap.used}/${cap.limit}). Cached try-ons remain available, or switch CLOTHSY_MODE=mock.`,
        },
        { status: 429 }
      );
    }
    reservedLiveCredit = true;
  }

  try {
    let uploadMs = 0;

    // 4. Upload or reuse person imageId via SHA-256 cache
    let personImageId = getCachedImageId(mode, "person", personHash);
    let personImageReused = Boolean(personImageId);
    if (!personImageId) {
      const uploaded = await provider.uploadImage(
        personBuffer,
        personMime,
        "person"
      );
      personImageId = uploaded.imageId;
      uploadMs += uploaded.uploadMs;
      setCachedImageId(mode, "person", personHash, personImageId);
      personImageReused = false;
    }

    // 5. Upload or reuse garment imageId via SHA-256 cache
    let garmentImageId = getCachedImageId(mode, "garment", garmentHash);
    let garmentImageReused = Boolean(garmentImageId);
    if (!garmentImageId) {
      const uploaded = await provider.uploadImage(
        garmentBuffer,
        garmentMime,
        "garment"
      );
      garmentImageId = uploaded.imageId;
      uploadMs += uploaded.uploadMs;
      setCachedImageId(mode, "garment", garmentHash, garmentImageId);
      garmentImageReused = false;
    }

    // 6. Create try-on job with verified consent: true
    const { jobId } = await provider.createTryOn({
      personImageId,
      garmentImageId,
      title: `SecondFit — ${item.title}`,
      consent: true,
      mockContext: {
        presetId: resolvedPresetId,
        garmentId: item.id,
        personDataUrl: resolvedPresetId ? undefined : personImageDataUrl,
      },
    });

    const record = {
      jobId,
      mode,
      personHash,
      garmentHash,
      createdAt: requestStart,
      uploadMs,
      personImageReused,
      garmentImageReused,
      consentVerified: true,
      cacheHit: false,
      dailyLiveUsed,
      dailyLiveLimit,
    };
    saveJobRecord(record);

    const payload: CreateTryOnResponse = {
      jobId,
      status: "queued",
      telemetry: buildTelemetry(record),
    };
    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    if (reservedLiveCredit) {
      refundDailyLiveCredit();
    }
    const message =
      err instanceof Error ? err.message : "Failed to start virtual try-on.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
