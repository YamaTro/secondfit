# SecondFit — Second-hand, First Fit

**HackTheFashion Global'26 · Track 3: Fashion for Everyone**

Second-hand and vintage clothing is one of the highest-impact ways to reduce fashion's carbon and water footprint, yet buying one-of-one resale garments online remains intimidating:
- **Vintage size drift:** A 1980s or 1990s tag reading `M` or `L` frequently measures 1–2 sizes smaller (or larger) than modern sizing due to era grading and wool shrinkage.
- **No inclusive model photography:** Resale listings usually have a single hanger or flat-lay photo—never shown across Petite, Regular, Curvy-Plus, and Tall bodies.
- **Final-sale anxiety:** One-of-one items rarely allow exchanges or returns.

**SecondFit** pairs **Clothsy AI Virtual Try-On** with a deterministic **Flat-Measurement Fit Confidence** engine so every shopper can inspect both *how a unique piece drapes on a body like theirs* and *how it will actually fit* before committing.

---

## Key Features

1. **Curated One-of-One Archive Catalog (`src/data/catalog.json`):** 6 vintage/resale pieces with tag size, flat chest/length/shoulder measurements, fabric stretch, condition notes, price, local editorial SVG garment illustrations, and estimated CO₂e & water savings (with WRAP UK / UNEP lifecycle source notes).
2. **Inclusive Adult Model Presets + Photo Upload:** 4 one-click adult presets (**Petite**, **Regular**, **Curvy-Plus**, **Tall**) rendered as locally stored SVG figures, plus custom JPEG/PNG/WebP photo upload.
3. **Client-Side Canvas Pre-Flight Check (`src/lib/preflight.ts`):** Normalizes uploaded photos (max 1024px, JPEG quality 0.86) and warns on very dark, overexposed, or low-resolution images before upload.
4. **Dual-Layer 18+ Adult Consent Gate:** The Try-On CTA stays disabled until the adult consent checkbox is checked, AND `POST /api/tryon` rejects any request unless `consent === true` with HTTP `400`.
5. **Deterministic Fit Confidence & Vintage Size Drift (`src/lib/fitConfidence.ts`):** Zero-LLM calculation comparing garment flat measurements and stretch against the user's chest measurement and fit preference (e.g., `Relaxed Fit — 88% Match`), plus explicit **Vintage Size Drift** alerts whenever a vintage tag disagrees with modern grading.
6. **Before/After Slider, AI Disclosure & Measured Telemetry:** Interactive comparison slider, prominent **"AI-Generated Virtual Try-On"** disclosure badge, and live latency/cache telemetry (`Upload ms`, `Processing ms`, `Total ms`, `Result Cache HIT/MISS`, `Person Image-ID REUSED/UPLOADED`, `Adult Consent VERIFIED`).

---

## Quick Start (Zero Environment Variables Required)

SecondFit runs out-of-the-box in **Mock Mode** with zero API keys, zero database, and zero external dependencies.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). A subtle **`MOCK MODE (Live API ready)`** badge appears in the header only when mock mode is active.

To verify the production build with no environment variables set:

```bash
npm run build
npm run start
```

---

## How the Clothsy AI API Is Used

All Clothsy API communication happens strictly server-side behind Next.js App Router Route Handlers (`src/app/api/tryon/*`) through the `TryOnProvider` abstraction (`src/lib/clothsy/`):

- **Base URL:** `https://api.clothsyai.fabricvton.com/api/v1` (configurable via `CLOTHSY_API_BASE`)
- **Authentication:** `Authorization: Bearer <CLOTHSY_API_KEY>` (never exposed to the browser)
- **Step 1 — Upload (`POST /images`):** Uploads normalized person and garment image buffers via `multipart/form-data` and receives 24-hour `imageId` tokens.
- **Step 2 — Create Try-On Job (`POST /tryons`):** Submits `{ person: { imageId }, garment: { imageId }, title, consent: true }` and receives a `jobId`.
- **Step 3 — Poll Status (`GET /tryons/{id}`):** Client polls `GET /api/tryon/[id]` (every ~2.2s in live mode, ~0.75s in mock mode) until `queued` → `processing` → `succeeded` (with `resultUrl`) or `failed`.
- **Resilience:** `LiveProvider` includes `AbortController` request timeouts (20s) and exponential backoff retries on `429` and `5xx` responses.
- **AI Transparency:** Every try-on result renders an on-screen **AI-Generated Virtual Try-On** disclosure badge alongside Clothsy's own AI-generated labeling.

`MockProvider` implements the exact same `TryOnProvider` interface and asynchronous state machine (`queued` → `processing` at ~1.5s → `succeeded` at ~3.0s), generating a pixel-aligned composite SVG preview showing the selected garment draped on the selected model preset (or uploaded photo).

---

## Switching to Live Mode

Create a `.env.local` file (see `.env.example`) or configure environment variables in Vercel:

```bash
CLOTHSY_MODE=live
CLOTHSY_API_KEY=your_clothsy_api_key_here
DAILY_LIVE_LIMIT=50
```

When `CLOTHSY_API_KEY` is set and `CLOTHSY_MODE=live` (or `CLOTHSY_MODE` is omitted):
1. The server automatically switches from `MockProvider` to `LiveProvider`.
2. The `MOCK MODE (Live API ready)` header badge disappears.
3. Built-in preset SVGs are automatically rasterized to JPEG on the client before submission so Clothsy receives crisp photographic inputs.

---

## Architecture

```text
+-------------------------------------------------------------------------+
|  Browser (Single-Screen Editorial Studio — Next.js Client Components)   |
|                                                                         |
|  [1. 6-Item Archive] -> [2. 4 Inclusive Presets / Upload + Canvas       |
|   Flat Measurements     Pre-Flight Check] -> [3. 18+ Consent Checkbox]  |
|           |                                             |               |
|           v                                             v               |
|  Deterministic Fit Confidence              POST /api/tryon (JSON)       |
|  & Vintage Size Drift (Client)             GET  /api/tryon/[id] (Poll)  |
+---------------------------------------------------------|---------------+
                                                          |
                                                          v
+-------------------------------------------------------------------------+
|  Next.js App Router BFF (Server-Only Route Handlers)                    |
|                                                                         |
|  1. Verify consent === true (else HTTP 400)                             |
|  2. SHA-256 hash person + garment buffers                               |
|  3. Result Cache lookup: (mode, personHash, garmentHash) -> 0 credits   |
|  4. Per-IP sliding-window rate limit + DAILY_LIVE_LIMIT cap (live only) |
|  5. Image-ID Cache lookup: (mode, role, hash) -> skip duplicate uploads |
|  6. Dispatch to TryOnProvider interface:                                |
|                                                                         |
|     +-----------------------------+   +------------------------------+  |
|     | MockProvider (default)      |   | LiveProvider (CLOTHSY_API_KEY|  |
|     | queued -> processing ->     |   | POST /api/v1/images          |  |
|     | succeeded (~3s) + local     |   | POST /api/v1/tryons          |  |
|     | composite SVG generator     |   | GET  /api/v1/tryons/{id}     |  |
|     +-----------------------------+   +------------------------------+  |
+-------------------------------------------------------------------------+
```

---

## Credit-Protection Design

Because live virtual try-on consumes 1 credit per completed job (with failed try-ons refunded), SecondFit protects API credits through four layered server-side controls:

1. **SHA-256 Result Cache (24h TTL):** Repeating the same `(person, garment)` pair returns the cached `resultUrl` immediately with `Result Cache: HIT (0 credits)`—skipping both uploads and try-on job creation.
2. **SHA-256 Image-ID Reuse (24h TTL):** When a shopper tries on a 2nd or 3rd vintage garment using the same model preset or uploaded photo, the server reuses the cached Clothsy `person` `imageId` (`Person Image-ID: REUSED`), cutting upload latency and bandwidth.
3. **Per-IP Sliding-Window Rate Limit:** Limits non-cached try-on job creations per IP over a 10-minute window (12/10min in live mode, 40/10min in mock mode), returning `429 Too Many Requests` with `Retry-After`.
4. **Daily Live Quota Cap (`DAILY_LIVE_LIMIT`):** Enforces a configurable UTC daily cap (default `50`) in live mode only. If an upstream API call or try-on job fails, the reserved daily count is automatically refunded.
