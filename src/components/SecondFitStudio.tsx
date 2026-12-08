"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MODEL_PRESETS } from "@/data/models";
import {
  BODY_CHEST_BY_SIZE_CM,
  computeFitConfidence,
} from "@/lib/fitConfidence";
import {
  rasterizeAssetToJpegDataUrl,
  runCanvasPreflight,
} from "@/lib/preflight";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import type {
  CatalogItem,
  CreateTryOnResponse,
  FitPreference,
  ModelPresetId,
  PollTryOnResponse,
  PreflightReport,
  StandardSize,
  TryOnJobStatus,
  TryOnTelemetry,
} from "@/types/secondfit";

interface SecondFitStudioProps {
  catalog: CatalogItem[];
  initialMode: "mock" | "live";
}

const STANDARD_SIZES: StandardSize[] = ["XS", "S", "M", "L", "XL", "2XL"];

function formatMs(ms: number): string {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(2)} s`;
  }
  return `${Math.round(ms)} ms`;
}

export function SecondFitStudio({
  catalog,
  initialMode,
}: SecondFitStudioProps) {
  // Step 1: Garment selection
  const [selectedGarmentId, setSelectedGarmentId] = useState<string>(
    catalog[0]?.id ?? ""
  );

  // Step 2: Body source (preset OR user upload)
  const [subjectSource, setSubjectSource] = useState<"preset" | "upload">(
    "preset"
  );
  const [selectedPresetId, setSelectedPresetId] =
    useState<ModelPresetId>("regular");
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [isCheckingImage, setIsCheckingImage] = useState(false);

  // Deterministic Fit Confidence inputs (auto-synced with preset, freely adjustable)
  const [userChestCm, setUserChestCm] = useState<number>(95);
  const [fitPreference, setFitPreference] = useState<FitPreference>("regular");

  // Step 3: Mandatory 18+ consent gate
  const [consentChecked, setConsentChecked] = useState<boolean>(false);

  // Try-on job & telemetry state
  const [jobStatus, setJobStatus] = useState<TryOnJobStatus | "idle">("idle");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultBeforeUrl, setResultBeforeUrl] = useState<string | null>(null);
  const [resultGarmentTitle, setResultGarmentTitle] = useState<string | null>(
    null
  );
  const [telemetry, setTelemetry] = useState<TryOnTelemetry | null>(null);
  const [tryOnError, setTryOnError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const selectedGarment = useMemo(
    () => catalog.find((c) => c.id === selectedGarmentId) ?? catalog[0],
    [catalog, selectedGarmentId]
  );

  const selectedPreset = useMemo(
    () =>
      MODEL_PRESETS.find((m) => m.id === selectedPresetId) ?? MODEL_PRESETS[1],
    [selectedPresetId]
  );

  const activeBeforeImage =
    subjectSource === "upload" && uploadedPhotoUrl
      ? uploadedPhotoUrl
      : selectedPreset.imagePath;

  const fitConfidence = useMemo(
    () =>
      computeFitConfidence({
        item: selectedGarment,
        userChestCm,
        fitPreference,
      }),
    [selectedGarment, userChestCm, fitPreference]
  );

  // Pre-compute vintage drift badge for each catalog card
  const catalogDriftMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeFitConfidence>["sizeDrift"]>();
    for (const item of catalog) {
      map.set(
        item.id,
        computeFitConfidence({ item, userChestCm: 95 }).sizeDrift
      );
    }
    return map;
  }, [catalog]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    };
  }, []);

  const stopTimers = () => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  const handleSelectPreset = (presetId: ModelPresetId) => {
    const preset = MODEL_PRESETS.find((m) => m.id === presetId);
    setSelectedPresetId(presetId);
    setSubjectSource("preset");
    if (preset) {
      setUserChestCm(preset.chestCm);
      setFitPreference(preset.fitPreferenceDefault);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsCheckingImage(true);
    setPreflightError(null);
    setTryOnError(null);

    try {
      const { normalizedDataUrl, report } = await runCanvasPreflight(file);
      setUploadedPhotoUrl(normalizedDataUrl);
      setPreflight(report);
      setSubjectSource("upload");
    } catch (err) {
      setPreflightError(
        err instanceof Error ? err.message : "Could not process photo."
      );
      setPreflight(null);
    } finally {
      setIsCheckingImage(false);
    }
  };

  const canRunTryOn =
    consentChecked &&
    jobStatus !== "queued" &&
    jobStatus !== "processing" &&
    (subjectSource === "preset" || Boolean(uploadedPhotoUrl));

  const handleRunTryOn = async () => {
    if (!canRunTryOn) return;

    stopTimers();
    setTryOnError(null);
    setResultUrl(null);
    setTelemetry(null);
    setJobStatus("queued");
    const startedAt = Date.now();
    setElapsedMs(0);

    elapsedTimerRef.current = setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);

    const beforeSnapshot = activeBeforeImage;
    const garmentTitleSnapshot = selectedGarment.title;

    try {
      let personImageDataUrl: string | undefined;
      if (subjectSource === "upload" && uploadedPhotoUrl) {
        personImageDataUrl = uploadedPhotoUrl;
      } else if (initialMode === "live") {
        // Rasterize built-in SVG preset to JPEG for live Clothsy API compatibility
        personImageDataUrl = await rasterizeAssetToJpegDataUrl(
          selectedPreset.imagePath
        );
      }

      const res = await fetch("/api/tryon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          garmentId: selectedGarment.id,
          presetId: subjectSource === "preset" ? selectedPreset.id : undefined,
          personImageDataUrl,
          consent: consentChecked,
        }),
      });

      const data = (await res.json()) as CreateTryOnResponse & {
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      setTelemetry(data.telemetry);

      // Instant result cache hit!
      if (data.status === "succeeded" && data.resultUrl) {
        stopTimers();
        setElapsedMs(data.telemetry.totalMs);
        setJobStatus("succeeded");
        setResultUrl(data.resultUrl);
        setResultBeforeUrl(beforeSnapshot);
        setResultGarmentTitle(garmentTitleSnapshot);
        return;
      }

      // Poll GET /api/tryon/[id] until succeeded or failed
      const pollIntervalMs = data.telemetry.mode === "live" ? 2200 : 750;

      const poll = async (jobId: string) => {
        try {
          const pollRes = await fetch(
            `/api/tryon/${encodeURIComponent(jobId)}`,
            { cache: "no-store" }
          );
          const pollData = (await pollRes.json()) as PollTryOnResponse & {
            error?: string;
          };

          if (!pollRes.ok) {
            throw new Error(pollData.error || `Polling error (${pollRes.status})`);
          }

          setTelemetry(pollData.telemetry);
          setJobStatus(pollData.status);

          if (pollData.status === "succeeded" && pollData.resultUrl) {
            stopTimers();
            setElapsedMs(pollData.telemetry.totalMs);
            setResultUrl(pollData.resultUrl);
            setResultBeforeUrl(beforeSnapshot);
            setResultGarmentTitle(garmentTitleSnapshot);
            return;
          }

          if (pollData.status === "failed") {
            stopTimers();
            setTryOnError(
              pollData.error || "Virtual try-on failed. Please try again."
            );
            return;
          }

          pollTimerRef.current = setTimeout(() => {
            void poll(jobId);
          }, pollIntervalMs);
        } catch (pollErr) {
          stopTimers();
          setJobStatus("failed");
          setTryOnError(
            pollErr instanceof Error
              ? pollErr.message
              : "Lost connection while polling try-on status."
          );
        }
      };

      pollTimerRef.current = setTimeout(() => {
        void poll(data.jobId);
      }, pollIntervalMs);
    } catch (err) {
      stopTimers();
      setJobStatus("failed");
      setTryOnError(
        err instanceof Error ? err.message : "Failed to run try-on."
      );
    }
  };

  const isRunning = jobStatus === "queued" || jobStatus === "processing";

  return (
    <div className="min-h-screen bg-[#F8F5F0] text-[#1A1816]">
      {/* Editorial Masthead */}
      <header className="border-b border-[#DFD7CA] bg-[#F8F5F0]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-baseline gap-3">
            <span
              className="text-2xl font-semibold tracking-tight text-[#1A1816]"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              SecondFit
            </span>
            <span className="hidden text-xs tracking-[0.18em] uppercase text-[#5E5850] sm:inline">
              Second-hand, First Fit
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-full border border-[#DFD7CA] bg-[#EFEAE1] px-3 py-1 text-[11px] font-medium tracking-wide text-[#5E5850] md:inline-flex">
              HackTheFashion &apos;26 · Track 3: Fashion for Everyone
            </span>
            {initialMode === "mock" && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-[#D4B895] bg-[#FDF4E3] px-3 py-1 text-[11px] font-semibold tracking-wide text-[#8C5214]"
                title="Running offline with local composite previews; set CLOTHSY_API_KEY and CLOTHSY_MODE=live to enable Clothsy v1 API."
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#B85C38]" />
                MOCK MODE (Live API ready)
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Intro Strip */}
      <section className="border-b border-[#E5DEC9] bg-editorial-grid">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B85C38]">
                Inclusive Vintage Virtual Fitting Room
              </p>
              <h1
                className="mt-1 text-3xl font-medium leading-tight tracking-tight text-[#1A1816] sm:text-4xl"
                style={{ fontFamily: "var(--font-serif)" }}
              >
                See how one-of-one second-hand clothes drape—and actually fit—on
                your body.
              </h1>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-[#5E5850]">
              <span className="rounded-md border border-[#DFD7CA] bg-[#F8F5F0] px-2.5 py-1">
                1. Pick Vintage Piece
              </span>
              <span className="rounded-md border border-[#DFD7CA] bg-[#F8F5F0] px-2.5 py-1">
                2. Body Preset or Photo
              </span>
              <span className="rounded-md border border-[#DFD7CA] bg-[#F8F5F0] px-2.5 py-1">
                3. 18+ Consent &amp; Try On
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Single-Screen Studio Workspace */}
      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* LEFT COLUMN (7 cols): Steps 1, 2, 3 */}
          <div className="space-y-8 lg:col-span-7">
            {/* STEP 1: ONE-OF-ONE CATALOG */}
            <section aria-labelledby="step-catalog">
              <div className="mb-3 flex items-baseline justify-between">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#B85C38]">
                    Step 01
                  </span>
                  <h2
                    id="step-catalog"
                    className="text-xl font-medium text-[#1A1816]"
                    style={{ fontFamily: "var(--font-serif)" }}
                  >
                    Select a One-of-One Archive Garment
                  </h2>
                </div>
                <span className="text-xs text-[#5E5850]">
                  6 curated resale pieces · flat-measured
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {catalog.map((item) => {
                  const isSelected = item.id === selectedGarment.id;
                  const drift = catalogDriftMap.get(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedGarmentId(item.id)}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                        isSelected
                          ? "border-[#1A1816] bg-white ring-1 ring-[#1A1816] shadow-md"
                          : "border-[#DFD7CA] bg-[#FBF9F5] hover:border-[#A89E90] hover:bg-white"
                      }`}
                    >
                      <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#F4EFE7]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.garmentImage}
                          alt={item.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <span className="absolute top-2 left-2 rounded bg-[#1A1816]/82 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#F8F5F0]">
                          Tag {item.tagSize}
                        </span>
                        {drift?.hasDrift && (
                          <span className="absolute top-2 right-2 rounded bg-[#FDF4E3]/95 border border-[#E2BA82] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#8C5214]">
                            Drift
                          </span>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-2.5">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-[#5E5850]">
                            {item.era} · {item.category}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-snug text-[#1A1816]">
                            {item.title}
                          </p>
                        </div>
                        <div className="mt-2 flex items-center justify-between border-t border-[#EFEAE1] pt-1.5">
                          <span className="font-mono text-xs font-semibold text-[#1A1816]">
                            ${item.priceUsd}
                          </span>
                          <span className="font-mono text-[10px] text-[#5E5850]">
                            Chest {item.measurements.chestFlatCm}cm
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Garment Spec Sheet & Sustainability Impact */}
              <div className="mt-4 rounded-xl border border-[#DFD7CA] bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EFEAE1] pb-3">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-widest text-[#5E5850]">
                      {selectedGarment.sku} · {selectedGarment.brand} ·{" "}
                      {selectedGarment.condition}
                    </p>
                    <h3 className="text-base font-semibold text-[#1A1816]">
                      {selectedGarment.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#5E5850]">
                      {selectedGarment.fabric} — {selectedGarment.conditionNote}
                    </p>
                  </div>
                  <span className="font-mono text-lg font-semibold text-[#1A1816]">
                    ${selectedGarment.priceUsd}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg bg-[#F8F5F0] p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-[#5E5850]">
                      Vintage Tag
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#1A1816]">
                      Size {selectedGarment.tagSize}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8F5F0] p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-[#5E5850]">
                      Flat Chest
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#1A1816]">
                      {selectedGarment.measurements.chestFlatCm} cm{" "}
                      <span className="text-[11px] font-normal text-[#5E5850]">
                        ({selectedGarment.measurements.chestFlatCm * 2} circ.)
                      </span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8F5F0] p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-[#5E5850]">
                      Length / Shoulder
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-[#1A1816]">
                      {selectedGarment.measurements.lengthCm} /{" "}
                      {selectedGarment.measurements.shoulderCm} cm
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#F8F5F0] p-2.5">
                    <p className="text-[10px] uppercase tracking-wider text-[#5E5850]">
                      Fabric Stretch
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold capitalize text-[#1A1816]">
                      {selectedGarment.stretch}
                    </p>
                  </div>
                </div>

                {/* Circular Sustainability Impact */}
                <div className="mt-3 flex flex-col gap-1.5 rounded-lg border border-[#CFE0D3] bg-[#E8F0EA]/75 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#2F4D37]">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="h-2 w-2 rounded-full bg-[#4B6B53]" />
                      Circular Impact:
                    </span>
                    <span className="font-mono">
                      ~{selectedGarment.sustainability.co2KgSaved} kg CO₂e saved
                    </span>
                    <span className="text-[#789780]">·</span>
                    <span className="font-mono">
                      ~
                      {selectedGarment.sustainability.waterLitersSaved.toLocaleString()}{" "}
                      L water saved
                    </span>
                  </div>
                  <p className="text-[10px] text-[#45634D] sm:max-w-[260px] sm:text-right">
                    {selectedGarment.sustainability.sourceNote}
                  </p>
                </div>
              </div>
            </section>

            {/* STEP 2: INCLUSIVE MODEL PRESETS + PHOTO UPLOAD & PRE-FLIGHT */}
            <section aria-labelledby="step-model">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#B85C38]">
                    Step 02
                  </span>
                  <h2
                    id="step-model"
                    className="text-xl font-medium text-[#1A1816]"
                    style={{ fontFamily: "var(--font-serif)" }}
                  >
                    Choose an Inclusive Adult Preset or Upload Your Photo
                  </h2>
                </div>
                <span className="text-xs text-[#5E5850]">
                  1-click diverse body presets or local Canvas pre-flight
                </span>
              </div>

              {/* 4 Inclusive Model Presets */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {MODEL_PRESETS.map((preset) => {
                  const isActive =
                    subjectSource === "preset" &&
                    selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                        isActive
                          ? "border-[#1A1816] bg-white ring-1 ring-[#1A1816] shadow-md"
                          : "border-[#DFD7CA] bg-[#FBF9F5] hover:border-[#A89E90] hover:bg-white"
                      }`}
                    >
                      <div className="aspect-[3/4] w-full overflow-hidden bg-[#EFEAE1]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preset.imagePath}
                          alt={`${preset.label} adult model preset`}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="p-2.5">
                        <p className="text-xs font-semibold text-[#1A1816]">
                          {preset.label}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] leading-tight text-[#5E5850]">
                          {preset.heightImperial} · Chest {preset.chestCm}cm
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* User Photo Upload + Canvas Pre-flight Check */}
              <div className="mt-3 rounded-xl border border-[#DFD7CA] bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#1A1816]">
                      Or upload your own front-facing adult photo (JPEG / PNG)
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5E5850]">
                      Pre-flight runs locally in your browser via Canvas:
                      normalizes max size to 1024px JPEG and checks resolution
                      &amp; lighting before upload.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isCheckingImage}
                      className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                        subjectSource === "upload"
                          ? "border-[#1A1816] bg-[#1A1816] text-white"
                          : "border-[#1A1816] bg-white text-[#1A1816] hover:bg-[#1A1816] hover:text-white"
                      }`}
                    >
                      {isCheckingImage
                        ? "Checking..."
                        : uploadedPhotoUrl
                        ? "Replace Photo"
                        : "Upload Photo"}
                    </button>
                    {subjectSource === "upload" && (
                      <button
                        type="button"
                        onClick={() => setSubjectSource("preset")}
                        className="rounded-lg border border-[#DFD7CA] px-2.5 py-2 text-xs text-[#5E5850] hover:bg-[#F8F5F0]"
                      >
                        Use Preset
                      </button>
                    )}
                  </div>
                </div>

                {preflightError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {preflightError}
                  </div>
                )}

                {preflight && (
                  <div
                    className={`mt-3 rounded-lg border px-3 py-2.5 text-xs ${
                      preflight.status === "pass"
                        ? "border-[#CFE0D3] bg-[#E8F0EA]/70 text-[#284530]"
                        : "border-[#E4C28E] bg-[#FDF4E3] text-[#7A4610]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wider text-[11px]">
                        Pre-flight Check:{" "}
                        {preflight.status === "pass"
                          ? "PASSED"
                          : "WARNING (You can still continue)"}
                      </span>
                      <span className="font-mono text-[11px]">
                        {preflight.originalWidth}×{preflight.originalHeight} →{" "}
                        {preflight.normalizedWidth}×{preflight.normalizedHeight}
                        px JPEG · Lum {preflight.avgLuminance}/255
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[11px]">
                      {preflight.messages.map((msg, i) => (
                        <li key={i}>• {msg}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Simple Fit Calibration Inputs (Deterministic Fit Confidence) */}
                <div className="mt-4 border-t border-[#EFEAE1] pt-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5E5850]">
                      Fit Calibration (No LLM — Flat Measurement Math)
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1A1816]">
                      Your Chest: {userChestCm} cm
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <div className="flex flex-wrap gap-1">
                      {STANDARD_SIZES.map((sz) => {
                        const chestVal = BODY_CHEST_BY_SIZE_CM[sz];
                        const isClosest =
                          Math.abs(userChestCm - chestVal) <= 3;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setUserChestCm(chestVal)}
                            className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                              isClosest
                                ? "bg-[#1A1816] text-white"
                                : "bg-[#F4EFE7] text-[#5E5850] hover:bg-[#E7DFD2]"
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="range"
                      min={76}
                      max={132}
                      value={userChestCm}
                      onChange={(e) => setUserChestCm(Number(e.target.value))}
                      aria-label="Chest measurement in centimeters"
                      className="h-1.5 flex-1 min-w-[120px] cursor-pointer accent-[#B85C38]"
                    />

                    <div className="flex rounded-lg border border-[#DFD7CA] bg-[#F8F5F0] p-0.5 text-[11px]">
                      {(["tailored", "regular", "relaxed"] as FitPreference[]).map(
                        (pref) => (
                          <button
                            key={pref}
                            type="button"
                            onClick={() => setFitPreference(pref)}
                            className={`rounded-md px-2 py-1 capitalize transition-colors ${
                              fitPreference === pref
                                ? "bg-white font-semibold text-[#1A1816] shadow-xs"
                                : "text-[#5E5850] hover:text-[#1A1816]"
                            }`}
                          >
                            {pref}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* STEP 3: CONSENT GATE & TRY-ON CTA */}
            <section
              aria-labelledby="step-consent"
              className="rounded-xl border border-[#DFD7CA] bg-white p-5 shadow-xs"
            >
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#B85C38]">
                Step 03 · Safety &amp; Consent Gate
              </span>
              <h2
                id="step-consent"
                className="mt-0.5 text-lg font-medium text-[#1A1816]"
                style={{ fontFamily: "var(--font-serif)" }}
              >
                Verify Adult Consent &amp; Generate Try-On
              </h2>

              <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-lg border border-[#E5DEC9] bg-[#FBF9F5] p-3.5 transition-colors hover:border-[#B85C38]/50">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#A89E90] accent-[#1A1816]"
                />
                <span className="text-xs leading-relaxed text-[#3A3530]">
                  <strong className="font-semibold text-[#1A1816]">
                    18+ Adult Consent Required:
                  </strong>{" "}
                  I confirm the person in the selected model or uploaded photo
                  is an adult (18+) who has consented to AI virtual try-on
                  processing. No images of minors are permitted. (Enforced both
                  here and server-side via <code className="font-mono">POST /api/tryon</code>.)
                </span>
              </label>

              {tryOnError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {tryOnError}
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={handleRunTryOn}
                  disabled={!canRunTryOn}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-semibold tracking-wide transition-all ${
                    canRunTryOn
                      ? "bg-[#1A1816] text-[#F8F5F0] hover:bg-[#B85C38] shadow-sm cursor-pointer"
                      : "bg-[#DFD7CA] text-[#8E867B] cursor-not-allowed"
                  }`}
                >
                  {isRunning ? (
                    <>
                      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#F8F5F0]/40 border-t-[#F8F5F0]" />
                      {jobStatus === "queued"
                        ? "Queued on Try-On Engine..."
                        : "Draping Vintage Garment..."}
                    </>
                  ) : (
                    <>
                      Try On &ldquo;{selectedGarment.title}&rdquo;
                      <span aria-hidden="true">→</span>
                    </>
                  )}
                </button>
              </div>
              {!consentChecked && (
                <p className="mt-2 text-[11px] text-[#7A7268]">
                  Check the 18+ adult consent box above to unlock virtual try-on.
                </p>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN (5 cols): Sticky Fitting Studio + Fit Confidence + Telemetry */}
          <aside className="space-y-5 lg:col-span-5 lg:sticky lg:top-20 lg:self-start">
            {/* STUDIO RESULT / PREVIEW FRAME */}
            <div className="rounded-2xl border border-[#DFD7CA] bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-[#5E5850]">
                    Virtual Fitting Studio
                  </p>
                  <p className="text-sm font-semibold text-[#1A1816]">
                    {resultUrl && resultGarmentTitle
                      ? resultGarmentTitle
                      : `${selectedGarment.title}`}
                  </p>
                </div>
                {resultUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setResultUrl(null);
                      setJobStatus("idle");
                    }}
                    className="rounded-md border border-[#DFD7CA] px-2.5 py-1 text-[11px] font-medium text-[#5E5850] hover:bg-[#F8F5F0]"
                  >
                    Clear Result
                  </button>
                )}
              </div>

              {resultUrl && resultBeforeUrl ? (
                <BeforeAfterSlider
                  beforeSrc={resultBeforeUrl}
                  afterSrc={resultUrl}
                  beforeLabel="Before"
                  afterLabel="Try-On"
                  altBefore="Original person image before virtual try-on"
                  altAfter={`AI-generated virtual try-on result for ${resultGarmentTitle ?? selectedGarment.title}`}
                />
              ) : (
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#DFD7CA] bg-[#EFEAE1]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeBeforeImage}
                    alt="Selected adult subject preview"
                    className={`h-full w-full object-cover transition-opacity duration-300 ${
                      isRunning ? "opacity-45" : "opacity-100"
                    }`}
                  />

                  {/* Floating mini swatch of the selected vintage piece */}
                  <div className="absolute right-3 bottom-3 w-24 overflow-hidden rounded-lg border border-white/80 bg-[#F4EFE7] shadow-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedGarment.garmentImage}
                      alt={selectedGarment.title}
                      className="aspect-[4/5] w-full object-cover"
                    />
                    <div className="bg-[#1A1816]/85 px-1.5 py-1 text-center font-mono text-[9px] text-[#F8F5F0]">
                      Tag {selectedGarment.tagSize} · $
                      {selectedGarment.priceUsd}
                    </div>
                  </div>

                  {/* Active Processing Overlay */}
                  {isRunning && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1A1816]/35 p-6 text-center backdrop-blur-[2px]">
                      <div className="w-full max-w-xs rounded-xl border border-white/25 bg-[#1A1816]/90 p-5 text-[#F8F5F0] shadow-xl">
                        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[#E9C79E]/30 border-t-[#E9C79E]" />
                        <p className="font-mono text-[11px] uppercase tracking-widest text-[#E9C79E]">
                          {jobStatus === "queued"
                            ? "Stage 1 / 2 · Queued"
                            : "Stage 2 / 2 · Processing Drape"}
                        </p>
                        <p className="mt-1 text-xs text-[#DFD7CA]">
                          {initialMode === "mock"
                            ? "Simulating Clothsy async state machine (queued → processing → succeeded)..."
                            : "Polling Clothsy v1 try-on pipeline..."}
                        </p>
                        <p className="mt-2 font-mono text-xs text-white">
                          Elapsed: {formatMs(elapsedMs)}
                        </p>
                      </div>
                    </div>
                  )}

                  {!isRunning && (
                    <div className="absolute top-3 left-3 rounded-full bg-[#1A1816]/75 px-3 py-1 text-[11px] font-medium text-[#F8F5F0] backdrop-blur-sm">
                      {subjectSource === "upload"
                        ? "Uploaded Photo (Pre-flight Ready)"
                        : `${selectedPreset.label} Preset`}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* DETERMINISTIC FIT CONFIDENCE & VINTAGE SIZE DRIFT CARD */}
            <div className="rounded-2xl border border-[#DFD7CA] bg-white p-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-[#5E5850]">
                    Deterministic Fit Confidence
                  </p>
                  <h3 className="mt-0.5 text-lg font-semibold text-[#1A1816]">
                    {fitConfidence.summary}
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 font-mono text-xs font-bold ${
                    fitConfidence.score >= 80
                      ? "bg-[#E8F0EA] text-[#2B4E35]"
                      : fitConfidence.score >= 60
                      ? "bg-[#FDF4E3] text-[#8C5214]"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {fitConfidence.score}%
                </span>
              </div>

              {/* Confidence Meter Bar */}
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EFEAE1]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    fitConfidence.score >= 80
                      ? "bg-[#4B6B53]"
                      : fitConfidence.score >= 60
                      ? "bg-[#C27829]"
                      : "bg-red-600"
                  }`}
                  style={{ width: `${fitConfidence.score}%` }}
                />
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[#4A443E]">
                {fitConfidence.guidance}
              </p>

              {/* Measurement Comparison Strip */}
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[#F8F5F0] p-2.5 font-mono text-[11px]">
                <div>
                  <span className="block text-[9.5px] uppercase text-[#7A7268]">
                    Garment Chest
                  </span>
                  <span className="font-semibold text-[#1A1816]">
                    {fitConfidence.garmentChestCircumferenceCm} cm
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] uppercase text-[#7A7268]">
                    Your Chest
                  </span>
                  <span className="font-semibold text-[#1A1816]">
                    {fitConfidence.userChestCm} cm
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] uppercase text-[#7A7268]">
                    Wearing Ease
                  </span>
                  <span
                    className={`font-semibold ${
                      fitConfidence.easeCm < 2
                        ? "text-red-700"
                        : "text-[#2B4E35]"
                    }`}
                  >
                    {fitConfidence.easeCm >= 0
                      ? `+${fitConfidence.easeCm}`
                      : fitConfidence.easeCm}{" "}
                    cm
                  </span>
                </div>
              </div>

              {/* Vintage Size Drift Warning Banner */}
              {fitConfidence.sizeDrift.hasDrift ? (
                <div className="mt-3 rounded-xl border border-[#E4BE82] bg-[#FDF4E3] p-3">
                  <div className="flex items-start gap-2">
                    <span
                      className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#A86416] text-[10px] font-bold text-white"
                      aria-hidden="true"
                    >
                      !
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#7A4610]">
                        {fitConfidence.sizeDrift.headline}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#8C5214]">
                        {fitConfidence.sizeDrift.detail}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-[#CFE0D3] bg-[#E8F0EA]/60 px-3 py-2 text-[11px] text-[#2F4D37]">
                  <strong>{fitConfidence.sizeDrift.headline}:</strong>{" "}
                  {fitConfidence.sizeDrift.detail}
                </div>
              )}
            </div>

            {/* MEASURED LATENCY & CREDIT-PROTECTION TELEMETRY PANEL */}
            <div className="rounded-2xl border border-[#DFD7CA] bg-[#1A1816] p-4 text-[#F8F5F0] shadow-xs">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <p className="font-mono text-[10px] uppercase tracking-widest text-[#E9C79E]">
                  Try-On Telemetry &amp; Credit Guard
                </p>
                <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-[#DFD7CA]">
                  {telemetry ? telemetry.mode : initialMode} provider
                </span>
              </div>

              {telemetry ? (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-3 gap-2 font-mono">
                    <div className="rounded-lg bg-white/5 p-2.5">
                      <span className="block text-[9.5px] uppercase text-[#A89E90]">
                        Upload
                      </span>
                      <span className="mt-0.5 block text-sm font-semibold text-white">
                        {formatMs(telemetry.uploadMs)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/5 p-2.5">
                      <span className="block text-[9.5px] uppercase text-[#A89E90]">
                        Processing
                      </span>
                      <span className="mt-0.5 block text-sm font-semibold text-white">
                        {formatMs(telemetry.processingMs)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/5 p-2.5">
                      <span className="block text-[9.5px] uppercase text-[#A89E90]">
                        Total
                      </span>
                      <span className="mt-0.5 block text-sm font-semibold text-[#E9C79E]">
                        {formatMs(telemetry.totalMs)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-2">
                      <span className="text-[#C7BEB2]">Result Cache</span>
                      <span
                        className={`font-mono font-semibold ${
                          telemetry.cacheHit
                            ? "text-emerald-300"
                            : "text-[#E9C79E]"
                        }`}
                      >
                        {telemetry.cacheHit ? "HIT (0 credits)" : "MISS"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-2">
                      <span className="text-[#C7BEB2]">Person Image-ID</span>
                      <span
                        className={`font-mono font-semibold ${
                          telemetry.personImageReused
                            ? "text-emerald-300"
                            : "text-white"
                        }`}
                      >
                        {telemetry.personImageReused ? "REUSED" : "UPLOADED"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-2">
                      <span className="text-[#C7BEB2]">Adult Consent</span>
                      <span className="font-mono font-semibold text-emerald-300">
                        {telemetry.consentVerified ? "VERIFIED" : "UNVERIFIED"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white/5 px-2.5 py-2">
                      <span className="text-[#C7BEB2]">Garment ID</span>
                      <span className="font-mono font-semibold text-white">
                        {telemetry.garmentImageReused ? "REUSED" : "UPLOADED"}
                      </span>
                    </div>
                  </div>

                  {telemetry.mode === "live" &&
                    typeof telemetry.dailyLiveUsed === "number" &&
                    typeof telemetry.dailyLiveLimit === "number" && (
                      <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-[11px] text-[#DFD7CA]">
                        <span>Daily Live Cap</span>
                        <span>
                          {telemetry.dailyLiveUsed} / {telemetry.dailyLiveLimit}
                        </span>
                      </div>
                    )}
                </div>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-[#B5ACA0]">
                  Run a try-on to measure Upload / Processing / Total latency
                  and inspect SHA-256 Image-ID reuse and Result Cache hits. Try
                  a second garment on the same model to see{" "}
                  <span className="font-mono text-[#E9C79E]">
                    Person Image-ID: REUSED
                  </span>
                  , or repeat a pair to see{" "}
                  <span className="font-mono text-emerald-300">
                    Result Cache: HIT
                  </span>
                  .
                </p>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Minimal Editorial Footer */}
      <footer className="mt-10 border-t border-[#DFD7CA] bg-[#F3EEE6]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 py-5 text-[11px] text-[#5E5850] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>
            <strong>SecondFit</strong> — Powered by Clothsy AI Virtual Try-On
            architecture + flat-measurement Fit Confidence.
          </p>
          <p>
            All virtual try-on previews are AI-generated. Adult (18+) consent
            enforced on client &amp; server.
          </p>
        </div>
      </footer>
    </div>
  );
}
