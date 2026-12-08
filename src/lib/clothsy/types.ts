import type { TryOnJobStatus } from "@/types/secondfit";

export type ClothsyMode = "mock" | "live";

export type UploadRole = "person" | "garment";

export interface UploadImageResult {
  imageId: string;
  uploadMs: number;
}

export interface CreateTryOnInput {
  personImageId: string;
  garmentImageId: string;
  title: string;
  consent: true;
  // Optional metadata used by MockProvider to synthesize accurate composite previews
  mockContext?: {
    presetId?: string;
    garmentId: string;
    personDataUrl?: string;
  };
}

export interface CreateTryOnOutput {
  jobId: string;
}

export interface GetTryOnOutput {
  status: TryOnJobStatus;
  resultUrl?: string;
  error?: string;
}

export interface TryOnProvider {
  readonly mode: ClothsyMode;
  uploadImage(
    buffer: Buffer,
    mimeType: string,
    role: UploadRole
  ): Promise<UploadImageResult>;
  createTryOn(input: CreateTryOnInput): Promise<CreateTryOnOutput>;
  getTryOn(jobId: string): Promise<GetTryOnOutput>;
}
