import { createHash, randomUUID } from "node:crypto";
import type { TryOnJobStatus } from "@/types/secondfit";

// Clothsy requires an Idempotency-Key (8-128 [A-Za-z0-9_-]) on try-on
// creation; retries with the same key return the same job instead of
// spending a second credit. Keys are derived from the request content so
// a retry of the same logical operation is idempotent.
function idempotencyKey(...parts: string[]): string {
  const digest = createHash("sha256")
    .update(parts.join("|"))
    .digest("hex")
    .slice(0, 32);
  return `sf-${digest}`;
}
import type {
  CreateTryOnInput,
  CreateTryOnOutput,
  GetTryOnOutput,
  TryOnProvider,
  UploadImageResult,
  UploadRole,
} from "./types";

const DEFAULT_API_BASE = "https://api.clothsyai.fabricvton.com/api/v1";
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RETRIES = 3;

function getApiBase(): string {
  return (process.env.CLOTHSY_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
}

function getApiKey(): string {
  const key = process.env.CLOTHSY_API_KEY?.trim();
  if (!key) {
    throw new Error("CLOTHSY_API_KEY is required when running in live mode.");
  }
  return key;
}

function normalizeStatus(raw: unknown): TryOnJobStatus {
  const s = String(raw ?? "").toLowerCase();
  if (s === "succeeded" || s === "success" || s === "completed" || s === "done") {
    return "succeeded";
  }
  if (s === "failed" || s === "error" || s === "cancelled" || s === "canceled") {
    return "failed";
  }
  if (s === "processing" || s === "running" || s === "in_progress") {
    return "processing";
  }
  return "queued";
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.status === 429 || response.status >= 500) {
        if (attempt < MAX_RETRIES) {
          const retryAfterHeader = response.headers.get("retry-after");
          const retryAfterMs = retryAfterHeader
            ? Number.parseFloat(retryAfterHeader) * 1000
            : NaN;
          const backoffMs = Number.isFinite(retryAfterMs)
            ? Math.min(8000, Math.max(500, retryAfterMs))
            : Math.min(8000, 600 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
      }

      return response;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < MAX_RETRIES) {
        const backoffMs = Math.min(6000, 500 * Math.pow(2, attempt));
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Clothsy API request failed after retries.");
}

function extensionFromMime(mimeType: string): string {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("svg")) return "svg";
  return "jpg";
}

export class LiveProvider implements TryOnProvider {
  public readonly mode = "live" as const;

  async uploadImage(
    buffer: Buffer,
    mimeType: string,
    role: UploadRole
  ): Promise<UploadImageResult> {
    const start = Date.now();
    const apiKey = getApiKey();
    const ext = extensionFromMime(mimeType);
    const filename = `secondfit-${role}.${ext}`;

    const formData = new FormData();
    const bytes = new Uint8Array(buffer);
    const blob = new Blob([bytes], { type: mimeType });
    formData.append("file", blob, filename);

    const res = await fetchWithRetry(`${getApiBase()}/images`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Idempotency-Key": idempotencyKey(
          role,
          createHash("sha256").update(buffer).digest("hex")
        ),
      },
      body: formData,
    });

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        (typeof json.message === "string" && json.message) ||
        (typeof json.error === "string" && json.error) ||
        `Clothsy POST /images failed (${res.status})`;
      throw new Error(msg);
    }

    const nested = (json.data as Record<string, unknown> | undefined) ?? {};
    const imageId =
      (typeof json.id === "string" && json.id) ||
      (typeof json.imageId === "string" && json.imageId) ||
      (typeof nested.id === "string" && nested.id) ||
      (typeof nested.imageId === "string" && nested.imageId);

    if (!imageId) {
      throw new Error("Clothsy POST /images returned no image id.");
    }

    return {
      imageId,
      uploadMs: Date.now() - start,
    };
  }

  async createTryOn(input: CreateTryOnInput): Promise<CreateTryOnOutput> {
    if (input.consent !== true) {
      throw new Error("Explicit adult consent (consent: true) is required.");
    }

    const apiKey = getApiKey();
    // POST /tryons is the sync endpoint: it waits up to ~45s for the
    // result, so give it a 60s per-attempt timeout instead of the 20s
    // default. The Idempotency-Key makes retries return the same job
    // instead of spending a second credit.
    const res = await fetchWithRetry(
      `${getApiBase()}/tryons`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(
            input.personImageId,
            input.garmentImageId,
            input.title
          ),
        },
        // The raw HTTP API takes flat fields (personImageId /
        // garmentImageId); the nested person: { imageId } shape is only
        // understood by the clothsy-ai SDK, which translates it.
        body: JSON.stringify({
          personImageId: input.personImageId,
          garmentImageId: input.garmentImageId,
          title: input.title,
          consent: true,
        }),
      },
      60_000
    );

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        (typeof json.message === "string" && json.message) ||
        (typeof json.error === "string" && json.error) ||
        `Clothsy POST /tryons failed (${res.status})`;
      throw new Error(msg);
    }

    const nested = (json.data as Record<string, unknown> | undefined) ?? {};
    const jobId =
      (typeof json.id === "string" && json.id) ||
      (typeof json.jobId === "string" && json.jobId) ||
      (typeof nested.id === "string" && nested.id) ||
      (typeof nested.jobId === "string" && nested.jobId);

    if (!jobId) {
      throw new Error("Clothsy POST /tryons returned no job id.");
    }

    return { jobId };
  }

  async getTryOn(jobId: string): Promise<GetTryOnOutput> {
    const apiKey = getApiKey();
    const res = await fetchWithRetry(
      `${getApiBase()}/tryons/${encodeURIComponent(jobId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      }
    );

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg =
        (typeof json.message === "string" && json.message) ||
        (typeof json.error === "string" && json.error) ||
        `Clothsy GET /tryons/${jobId} failed (${res.status})`;
      return { status: "failed", error: msg };
    }

    const nested = (json.data as Record<string, unknown> | undefined) ?? {};
    const output = (json.output as Record<string, unknown> | undefined) ?? {};
    const status = normalizeStatus(json.status ?? nested.status);
    const resultUrl =
      (typeof json.resultUrl === "string" && json.resultUrl) ||
      (typeof json.result_url === "string" && json.result_url) ||
      (typeof nested.resultUrl === "string" && nested.resultUrl) ||
      (typeof nested.result_url === "string" && nested.result_url) ||
      (typeof output.url === "string" && output.url) ||
      undefined;

    const error =
      (typeof json.error === "string" && json.error) ||
      (typeof nested.error === "string" && nested.error) ||
      undefined;

    return {
      status,
      resultUrl,
      error,
    };
  }
}
