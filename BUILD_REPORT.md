# SecondFit — Build Report

## 1. Files Created

### Project Configuration & Documentation
- `package.json` — Minimal dependencies (`next`, `react`, `react-dom`, `tailwindcss`, `@tailwindcss/postcss`, `typescript`, `@types/*`).
- `tsconfig.json` — Strict TypeScript configuration with `@/*` path alias.
- `next.config.ts` — Next.js App Router config (`images.unoptimized: true` for offline SVG/data-URL rendering).
- `postcss.config.mjs` — Tailwind CSS v4 PostCSS plugin configuration.
- `.gitignore` — Standard Next.js/Node ignore rules.
- `.env.example` — Documented environment variables (`CLOTHSY_MODE`, `CLOTHSY_API_KEY`, `CLOTHSY_API_BASE`, `DAILY_LIVE_LIMIT`).
- `README.md` — Full English project documentation (overview, Track 3, run instructions, Clothsy v1 API usage, live-mode switch, architecture diagram, credit-protection design).
- `BUILD_REPORT.md` — This report.

### Static Catalog & Local Editorial SVG Assets
- `src/data/catalog.json` — 6 one-of-one second-hand/vintage items with `tagSize`, flat measurements (`chestFlatCm`, `lengthCm`, `shoulderCm`), `stretch`, `condition`, `priceUsd`, CO₂e/water saved with lifecycle source notes, and visual styling metadata.
- `src/data/models.ts` — 4 inclusive adult model presets (`petite`, `regular`, `curvy-plus`, `tall`) with body proportions and default fit calibration.
- `public/garments/chore-jacket.svg` — 1994 French Workwear Chore Jacket illustration.
- `public/garments/cashmere-knit.svg` — 1980s Oatmeal Cashmere Fisherman Knit illustration.
- `public/garments/silk-camp-shirt.svg` — Y2K Raw Silk Camp-Collar Shirt illustration.
- `public/garments/terracotta-blazer.svg` — 1990s Terracotta Unstructured Linen Blazer illustration.
- `public/garments/breton-tee.svg` — Early-2000s Breton Heavy Jersey Tee illustration.
- `public/garments/velvet-vest.svg` — 1970s Mulberry Velvet Studio Vest illustration.
- `public/models/petite.svg` — Petite adult model preset (157 cm / chest 84 cm).
- `public/models/regular.svg` — Regular adult model preset (171 cm / chest 95 cm).
- `public/models/curvy-plus.svg` — Curvy-Plus adult model preset (168 cm / chest 112 cm).
- `public/models/tall.svg` — Tall adult model preset (185 cm / chest 102 cm).

### Core Domain Logic & Clothsy Provider Abstraction
- `src/types/secondfit.ts` — Shared TypeScript interfaces for catalog, presets, fit confidence, pre-flight check, and try-on telemetry.
- `src/lib/fitConfidence.ts` — Deterministic (zero-LLM) Fit Confidence calculator (`computeFitConfidence`) and Vintage Size Drift detector comparing tag size vs. flat-measured modern grading.
- `src/lib/preflight.ts` — Client-side HTML5 Canvas image pre-flight normalizer (max 1024px JPEG @ 0.86 quality, low-res and dark/overexposed luminance warnings) plus preset rasterizer for live mode.
- `src/lib/clothsy/types.ts` — `TryOnProvider` interface (`uploadImage`, `createTryOn`, `getTryOn`).
- `src/lib/clothsy/mockComposite.ts` — Runtime SVG composite generator draping the chosen catalog garment silhouette/pattern onto the exact chosen model preset (or uploaded photo in mock mode).
- `src/lib/clothsy/mockProvider.ts` — `MockProvider` implementing the async state machine (`queued` → `processing` at ~1.5s → `succeeded` at ~3.0s).
- `src/lib/clothsy/liveProvider.ts` — `LiveProvider` implementing the official Clothsy v1 API (`POST /images`, `POST /tryons` with `consent: true`, `GET /tryons/{id}`) with Bearer auth, 20s `AbortController` timeouts, and exponential backoff on `429`/`5xx`.
- `src/lib/clothsy/cache.ts` — SHA-256 in-memory 24h caches for `(mode, role, hash) -> imageId` reuse and `(mode, personHash, garmentHash) -> resultUrl` deduplication, plus job telemetry store.
- `src/lib/clothsy/creditGuard.ts` — Per-IP sliding-window rate limiter and UTC-day `DAILY_LIVE_LIMIT` guard (live mode only, with automatic refund on failure).
- `src/lib/clothsy/index.ts` — Provider resolver (`CLOTHSY_MODE=mock|live`, defaulting to `mock` when `CLOTHSY_API_KEY` is unset).

### Next.js App Router Pages, Components & API Routes
- `src/app/globals.css` — Tailwind CSS v4 editorial theme palette & typography tokens.
- `src/app/layout.tsx` — Root layout and metadata.
- `src/app/page.tsx` — Server component reading server-side mode (`resolveClothsyMode`) and passing static catalog + mode to the studio client.
- `src/components/BeforeAfterSlider.tsx` — Pointer/touch/keyboard Before/After comparison slider with mandatory **AI-Generated Virtual Try-On** disclosure badge.
- `src/components/SecondFitStudio.tsx` — Single-screen editorial studio flow: catalog picker, flat-measurement & circular impact sheet, inclusive presets & photo upload with Canvas pre-flight check, fit calibration, 18+ consent gate, async try-on polling, live Fit Confidence + Vintage Size Drift warning, and latency/cache telemetry panel.
- `src/app/api/tryon/route.ts` — `POST /api/tryon` BFF route (enforces `consent === true` with HTTP `400`, SHA-256 result cache, per-IP rate limit, `DAILY_LIVE_LIMIT`, SHA-256 image-ID reuse).
- `src/app/api/tryon/[id]/route.ts` — `GET /api/tryon/[id]` BFF polling route returning live status, `resultUrl`, and measured latency/cache telemetry.

---

## 2. Build & Verification Results

Executed with `CLOTHSY_API_KEY`, `CLOTHSY_MODE`, and `DAILY_LIVE_LIMIT` explicitly unset:

```text
> secondfit@1.0.0 typecheck
> tsc --noEmit

> secondfit@1.0.0 build
> next build

   ▲ Next.js 15.5.29

   Creating an optimized production build ...
 ✓ Compiled successfully in 89s
 ✓ Linting and checking validity of types 
 ✓ Collecting page data 
 ✓ Generating static pages (4/4)
 ✓ Collecting build traces 
 ✓ Finalizing page optimization 

Route (app)                                 Size  First Load JS
┌ ƒ /                                    10.8 kB         114 kB
├ ○ /_not-found                            989 B         104 kB
├ ƒ /api/tryon                             126 B         103 kB
└ ƒ /api/tryon/[id]                        126 B         103 kB
+ First Load JS shared by all             103 kB
  ├ chunks/255-73938ce8a8eac1ad.js       46.6 kB
  ├ chunks/4bd1b696-c023c6e3521b1417.js  54.2 kB
  └ other shared chunks (total)           1.9 kB

○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

### Production Server Smoke Test (`next start`, zero env vars)
- `GET /` → HTTP `200`, renders `SecondFit` and `MOCK MODE (Live API ready)` badge.
- `POST /api/tryon` with `consent: false` → HTTP `400` (server-side consent gate verified).
- `POST /api/tryon` #1 (`vintage-chore-94` + `regular`, `consent: true`) → `queued` → polled `GET /api/tryon/[id]` through `queued -> processing -> succeeded`, returned valid `data:image/svg+xml;base64,...` composite in `3818 ms`.
- Repeat identical pair → instant `succeeded` with `cacheHit: true`, `uploadMs: 0`.
- Second garment (`cashmere-knit-80s`) on same `regular` preset → `personImageReused: true`, `garmentImageReused: false`, `cacheHit: false`.

---

## 3. Simplifications & Design Decisions

1. **Runtime-Generated Composite SVGs (Data URLs) in Mock Mode:** Instead of pre-baking 24 static files (`6 garments × 4 presets`) under `public/mock-results/`, `src/lib/clothsy/mockComposite.ts` deterministically renders pixel-aligned SVG composites at runtime as base64 data URLs. This keeps the repo clean and also supports user-uploaded photos in mock mode seamlessly.
2. **System Editorial Font Stacks (No `next/font/google`):** Used curated local serif/sans/monospace stacks rather than fetching Google Fonts at build time so `npm run build` succeeds 100% deterministically in offline or restricted build environments.
3. **In-Memory Caches & Rate Limits:** Per `SPEC.md` ("NO database", "In-memory Maps are fine"), SHA-256 image/result caches, per-IP rate windows, and `DAILY_LIVE_LIMIT` counters use `globalThis`-backed in-memory Maps with 24h TTLs (suitable for single-instance demos; note that multi-instance serverless deployments on Vercel reset per cold start).
4. **Live Mode Preset Rasterization:** Because Clothsy's live VTON API expects raster photos rather than SVGs, the client automatically rasterizes built-in SVG model presets via Canvas to JPEG when `initialMode === "live"` while continuing to pass `presetId` cleanly in mock mode.
