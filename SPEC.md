# SecondFit — Implementation Spec (for Codex CLI)

Decision: Neon consultation NEON-20261202-HACKTHEFASHION-01 (2026-12-02, gemini-4-neon-high). Adopted as-is.
Contest: HackTheFashion Global'26 (Devpost), Track 3 "Fashion for Everyone". Deadline (safe side): 2027-01-01 07:00 JST. All UI/submission text in ENGLISH.

## Concept
**SecondFit — Second-hand, First Fit.** One-of-one second-hand / vintage clothes are sustainable but hard to buy: vintage size drift (tag says M, measures like a modern S), no photos on diverse bodies, and often no returns. SecondFit combines Clothsy AI virtual try-on with flat-measurement-based Fit Confidence so anyone can check both *how it looks* and *how it will actually fit* before buying a unique item.

## Stack
- Next.js (App Router) + TypeScript + Tailwind CSS, single repo, NO database, NO auth, NO cart/payment, NO external LLM.
- Static JSON catalog. API key server-side only (Route Handlers / BFF).
- Deploy target later: Vercel Hobby. Must build with `npm run build` with no API key set (mock mode).

## Clothsy API (official, verified 2026-12-02 from clothsyai.fabricvton.com/docs/api)
- Base: https://api.clothsyai.fabricvton.com/api/v1 ; Auth: `Authorization: Bearer <CLOTHSY_API_KEY>`; server-only.
- POST /images (file upload) -> image id (valid 24h). Or pass a public HTTPS URL.
- POST /tryons { person: {imageId|url}, garment: {imageId|url}, title, consent: true } -> job id.
- GET /tryons/{id} -> poll every 2-3s until status success/failed; resultUrl valid 24h. Sync endpoint exists (~55s).
- 1 credit per finished try-on; failed try-ons refunded. Results carry an AI-generated label; also disclose AI generation on screen.
- Person must be an adult who consented. No minors' images.

## Provider abstraction (src/lib/clothsy/)
Interface `TryOnProvider`:
- uploadImage(buffer, mimeType, role: 'person'|'garment') -> { imageId, uploadMs }
- createTryOn({ personImageId, garmentImageId, title, consent: true }) -> { jobId }
- getTryOn(jobId) -> { status: 'queued'|'processing'|'succeeded'|'failed', resultUrl?, error? }
- Env `CLOTHSY_MODE=mock|live`; default: mock when CLOTHSY_API_KEY is unset.
- MockProvider: same contract/state machine (queued -> processing after ~1.5s -> succeeded after ~3s). Result = a locally generated composite preview (SVG/PNG under public/mock-results/ or a data-built SVG showing the model silhouette wearing the garment color/pattern). Show a small "MOCK MODE (Live API ready)" badge in mock mode only.
- LiveProvider: implement the real v1 flow above with timeouts and backoff on 429/5xx. SHA-256 based caching: (1) person imageId cache (skip re-upload for 2nd/3rd garment), (2) (personHash, garmentHash) result cache. In-memory Maps are fine.

## Must-have features
1. Catalog: 6 static one-of-one resale items (JSON in src/data/catalog.json). Each: id, title, tagSize, flat measurements (chest, length), fabric stretch, condition, price, estimated CO2/water saved (with a source note), garment image. Garment "images" may be locally created SVG illustrations (front view, solid background) so the app runs fully offline in mock mode.
2. Inclusive adult model presets: 4 presets (Petite / Regular / Curvy-Plus / Tall) as locally created SVG figures, selectable in 1 click, PLUS user photo upload (JPEG/PNG).
3. Consent gate: 18+ consent checkbox required in UI (button disabled otherwise) AND server-side: BFF returns 400 unless consent === true.
4. Pre-flight check (client, Canvas): normalize uploaded photo (max dimension, JPEG quality), warn on very dark / very low-resolution images; show pass/warn result before submitting.
5. Try-on flow: POST /api/tryon (upload + create job) -> client polls GET /api/tryon/[id]. Result view: Before/After comparison slider, AI-generated disclosure badge, measured latency panel (Upload / Processing / Total ms, Cache Hit/Miss, Image-ID Reused, Consent Verified).
6. Fit Confidence (deterministic, no LLM): from user's selected body preset / simple size input vs item flat measurements -> e.g. "Relaxed Fit — 88% Match", plus a "Vintage Size Drift" warning when tag size and measurements disagree with modern sizing.
7. Credit guard: result cache + simple per-IP rate limit in the BFF + a configurable DAILY_LIVE_LIMIT env (live mode only).
8. Landing/app in ONE screen flow: pick item -> pick model or upload -> consent -> try on -> result. Editorial, polished design (this is judged on Design). English only.

## Out of scope (do NOT implement)
Login/auth, database, storage services, cart, checkout, seller forms, wardrobe management, multi-item outfit recommendation, any external LLM, any ML/pose library.

## Deliverables in this pass
- Full source under this app/ directory.
- README.md (English): what it is, track, how to run (npm install, npm run dev/build), how the Clothsy API is used, how to switch to live (set CLOTHSY_API_KEY, CLOTHSY_MODE=live), architecture diagram in text, credit-protection design.
- The app must pass `npm run build` in mock mode with no env vars set.

## Live integration notes (verified 2026-12-06, key received 19:59 JST)
- API key stored in `app/.env.local` (chmod 600, gitignored). 100 credits; smoke test used 1 (99 left).
- `POST /images` accepts JPEG/PNG/WebP only (SVG rejected/hangs). Preset and garment art ships as SVG, so `public/models/png/` and `public/garments/png/` hold sharp-rasterized 480x640 PNGs; `readLiveAsset()` in `src/app/api/tryon/route.ts` prefers the PNG sibling in live mode.
- `POST /tryons` (raw HTTP) requires flat fields `personImageId` / `garmentImageId` (the SDK's nested `person: { imageId }` shape is translated by the SDK, not accepted raw) and an `Idempotency-Key` header (8-128 chars). Keys are content-derived (`sf-<sha256>` prefix) so retries do not spend a second credit.
- `POST /tryons` is the sync endpoint: waits up to ~45s. Live provider timeout for it is 60s.
- Live smoke (2026-12-06): real full-body photo + 1994 chore jacket -> succeeded in ~28s, result verified visually. Repeat of the same pair returned a cache hit in 10ms with 0 extra credits.
- Illustrated model presets do NOT pass the live API's face check (422 PERSON_PHOTO_REJECTED). Live try-on requires a real photo; presets are mock/demo only.
