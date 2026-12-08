import crypto from "crypto";
import { buildMockCompositeDataUrl } from "./mockComposite";
import type {
  CreateTryOnInput,
  CreateTryOnOutput,
  GetTryOnOutput,
  TryOnProvider,
  UploadImageResult,
  UploadRole,
} from "./types";

interface MockJobState {
  jobId: string;
  createdAt: number;
  resultUrl: string;
}

const globalForMock = globalThis as unknown as {
  __secondfitMockJobs?: Map<string, MockJobState>;
};

function getMockJobs(): Map<string, MockJobState> {
  if (!globalForMock.__secondfitMockJobs) {
    globalForMock.__secondfitMockJobs = new Map();
  }
  return globalForMock.__secondfitMockJobs;
}

const PROCESSING_AFTER_MS = 1500;
const SUCCEEDED_AFTER_MS = 3000;

export class MockProvider implements TryOnProvider {
  public readonly mode = "mock" as const;

  async uploadImage(
    buffer: Buffer,
    _mimeType: string,
    role: UploadRole
  ): Promise<UploadImageResult> {
    const start = Date.now();
    // Deterministic brief upload latency simulation (60-140ms)
    const simulatedDelay = 70 + (buffer.length % 65);
    await new Promise((resolve) => setTimeout(resolve, simulatedDelay));
    const hashPrefix = crypto
      .createHash("sha256")
      .update(buffer)
      .digest("hex")
      .slice(0, 12);
    return {
      imageId: `mock_${role}_${hashPrefix}`,
      uploadMs: Date.now() - start,
    };
  }

  async createTryOn(input: CreateTryOnInput): Promise<CreateTryOnOutput> {
    if (input.consent !== true) {
      throw new Error("Consent must be explicitly verified before creating a try-on.");
    }
    const jobId = `mock_job_${crypto.randomBytes(8).toString("hex")}`;
    const resultUrl = buildMockCompositeDataUrl({
      garmentId: input.mockContext?.garmentId ?? "vintage-chore-94",
      presetId: input.mockContext?.presetId,
      personDataUrl: input.mockContext?.personDataUrl,
    });

    getMockJobs().set(jobId, {
      jobId,
      createdAt: Date.now(),
      resultUrl,
    });

    return { jobId };
  }

  async getTryOn(jobId: string): Promise<GetTryOnOutput> {
    const job = getMockJobs().get(jobId);
    if (!job) {
      return {
        status: "failed",
        error: "Mock try-on job not found or expired.",
      };
    }

    const elapsed = Date.now() - job.createdAt;
    if (elapsed < PROCESSING_AFTER_MS) {
      return { status: "queued" };
    }
    if (elapsed < SUCCEEDED_AFTER_MS) {
      return { status: "processing" };
    }
    return {
      status: "succeeded",
      resultUrl: job.resultUrl,
    };
  }
}
