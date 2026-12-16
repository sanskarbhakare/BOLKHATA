# Dukaan AI

Voice-first shop management web application (PWA) for Indian kirana stores and small retailers, built Marathi-first with full support for Marathi, Hindi, and English.

## Documentation

- **Architecture & Pipelines (Mermaid)**: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Database Schema & RLS Overview**: [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md)
- **Backend API Routes Reference**: [`docs/API_ROUTES.md`](docs/API_ROUTES.md)
- **Demo Test Checklist**: [`docs/DEMO_TEST_CHECKLIST.md`](docs/DEMO_TEST_CHECKLIST.md)
- **SQL Schema & Migrations**: [`supabase/schema.sql`](supabase/schema.sql)

## Quick Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` (or configure secrets in your hosting environment) and set:
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `SARVAM_API_KEY` (plus optional model overrides: `SARVAM_STT_MODEL`, `SARVAM_LLM_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER`, `SARVAM_TRANSLATE_MODEL`)
   - All keys stay strictly server-side; none are prefixed with `VITE_`.
3. **Apply the database schema**:
   Run the full [`supabase/schema.sql`](supabase/schema.sql) script in the Supabase SQL Editor. It creates all 8 tables, triggers, indexes, Row Level Security (RLS) policies, and idempotent audit/voice-speed migrations.
4. **Run the app**:
   ```bash
   npm run dev
   ```
   The Express + Vite server listens on `http://localhost:3000`.

---

## Verification Status (Honest Test Report)

### What Has Been Tested & Verified

- **TypeScript Static Type Checking (`npm run lint` / `tsc --noEmit`)**: Executed cleanly with zero errors across frontend (`src/`), backend (`server/`), and shared config (`config/`).
- **Production Build & PWA Generation (`npm run build` / `vite build`)**: Executed cleanly; verified generation of `dist/manifest.webmanifest`, `dist/sw.js`, and precached static assets.
- **Live Server & Public Endpoint Smoke Checks**: Started the Express + Vite server on port `3000` and verified HTTP `200` responses for:
  - `/api/config/status`
  - `/api/health`
  - `/manifest.webmanifest`
  - `/pwa-192x192.png`, `/pwa-512x512.png`, `/pwa-maskable-512x512.png`, `/apple-touch-icon.png`
- **Auth Guard Smoke Check**: Verified that protected API routes reject requests lacking a valid `Authorization: Bearer <token>` header.

### What Has NOT Been Executed in This Environment

Because live external credentials (`SUPABASE_*`, `SARVAM_API_KEY`) and physical mobile hardware were not attached to this build sandbox, the following flows have **not** been executed end-to-end against live external services here and must be verified with your real keys using [`docs/DEMO_TEST_CHECKLIST.md`](docs/DEMO_TEST_CHECKLIST.md):

- **Live Supabase Auth & Multi-User RLS Isolation**: Real signup/login, session cookie refresh, onboarding writes, and verifying two real user accounts cannot read or mutate each other's rows in Supabase PostgreSQL.
- **Live CRUD & Ledger Persistence**: Real database reads/writes for Inventory, Sales, Purchases, Expenses, Smart Billing, Khata/Udhaar balances, Audit History Undo/Edit, Reports, Proactive Insights, and Voice Speed timestamp aggregation.
- **Live Sarvam AI Calls**: Real network calls to Sarvam Saaras STT, Sarvam-105B structured intent extraction, Sarvam Bulbul TTS (spoken transaction confirmations, AI Advisor voice replies, Spoken End-of-Day Summary), and Sarvam Translation API.
- **Real Browser Microphone & Audio Playback**: `MediaRecorder` capture (`audio/webm` / `audio/mp4`) and spoken audio playback across Android Chrome and iOS Safari.
- **Real Mobile PWA Installation & WhatsApp Handoff**: Installing to Android/iOS home screens, testing standalone launch mode, offline transition detection on a phone, and opening pre-filled WhatsApp Khata reminders on mobile devices.

---

## Known Limitations

1. **Internet Required for Voice & Saving**: The PWA caches the static app shell for fast loading, but **offline voice recording, AI extraction, and offline transaction queuing/sync are not supported**. When offline, the app displays an honest banner stating that internet is required to record and save entries.
2. **Database Migration Required for Voice Speed Stat**: The Dashboard "Speed" stat (`voice_started_at`, `voice_duration_ms` on `public.transactions`) requires running Section 12 of `supabase/schema.sql` on existing Supabase databases. If the columns are not yet present, saving transactions still succeeds safely via fallback, and the Speed card simply displays `—`.
3. **Client/Server Clock Skew on Voice Speed**: Voice speed measures elapsed time between the browser timestamp when the mic button is pressed (`startedAt`) and the server timestamp when confirmed entries are saved (`Date.now()`). Entries outside `100ms` to `15 minutes` (or skewed device clocks) are ignored rather than polluting the average.
4. **Sequential Multi-Table Updates**: Inventory stock updates, Khata balance adjustments, and audit transaction inserts run as sequenced Supabase queries with compensating rollback logic on error rather than a single PostgreSQL stored-procedure transaction. Under high concurrent writes from multiple devices on the exact same product/customer simultaneously, race conditions are possible.
5. **Single Shop per User UI**: The schema supports `shops.owner_id`, but the current frontend onboarding and settings workflows assume one primary shop per logged-in owner.
6. **Sarvam Model Availability**: Sarvam model names (`SARVAM_STT_MODEL`, `SARVAM_LLM_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TRANSLATE_MODEL`) are configurable via environment variables because provider model aliases evolve over time; if Sarvam deprecates or renames a model, update `.env` without changing application code.
7. **PDF Export**: Reports PDF export relies on the browser's print-to-PDF engine (and printable Smart Billing invoices use `@media print` CSS); formatting can vary slightly across mobile browsers.
