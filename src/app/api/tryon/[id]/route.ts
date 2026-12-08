import { NextRequest, NextResponse } from "next/server";
import {
  buildTelemetry,
  getJobRecord,
  getTryOnProvider,
  refundDailyLiveCredit,
  saveJobRecord,
  setCachedTryOnResult,
} from "@/lib/clothsy";
import type { PollTryOnResponse } from "@/types/secondfit";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: jobId } = await context.params;
  if (!jobId || jobId.length > 160) {
    return NextResponse.json({ error: "Invalid job ID." }, { status: 400 });
  }

  const record = getJobRecord(jobId);
  if (!record) {
    return NextResponse.json(
      { error: "Try-on job not found or expired." },
      { status: 404 }
    );
  }

  // Return immediately if already finalized
  if (record.resultUrl && record.completedAt) {
    const payload: PollTryOnResponse = {
      jobId,
      status: "succeeded",
      resultUrl: record.resultUrl,
      telemetry: buildTelemetry(record),
    };
    return NextResponse.json(payload, { status: 200 });
  }

  const provider = getTryOnProvider();
  const result = await provider.getTryOn(jobId);

  if (result.status === "succeeded" && result.resultUrl) {
    record.completedAt = Date.now();
    record.resultUrl = result.resultUrl;
    saveJobRecord(record);

    setCachedTryOnResult(
      record.mode,
      record.personHash,
      record.garmentHash,
      jobId,
      result.resultUrl
    );
  } else if (result.status === "failed" && !record.completedAt) {
    record.completedAt = Date.now();
    saveJobRecord(record);
    if (record.mode === "live") {
      refundDailyLiveCredit();
    }
  }

  const payload: PollTryOnResponse = {
    jobId,
    status: result.status,
    resultUrl: result.resultUrl,
    error: result.error,
    telemetry: buildTelemetry(record),
  };

  return NextResponse.json(payload, { status: 200 });
}
