# Dukaan AI — Architecture Overview

Dukaan AI is a full-stack React + Express + Supabase web application (installable as a PWA) designed for Indian kirana shops and small retailers in Marathi, Hindi, and English.

All secret credentials (`SARVAM_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), financial calculations, stock updates, Khata balances, and Sarvam AI calls execute exclusively on the Express backend—never in the browser.

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Browser / Mobile PWA (React 19 + Vite + Tailwind)"]
    UI["Mobile-First UI\nVoice Home (/), Today (/today), Dashboard (/dashboard),\nKhata (/khata), Stock (/inventory), Billing, Reports, Advisor, History"]
    SW["Workbox Service Worker\n(Static Asset & Font Cache)\n/api/* Excluded"]
    Mic["MediaRecorder API\n(Audio Capture + Mic Timestamp)"]
    AuthCtx["AuthContext\n(In-Memory Access Token +\nHttpOnly Refresh Cookie)"]
  end

  subgraph Server["Express Backend (server.ts -> server/app.ts)"]
    AuthMW["requireAuth Middleware\n(Verifies Supabase JWT &\nCreates Scoped User Client)"]
    Routes["API Routers (/api/*)\nauth · shop · inventory · ledger · voice\nkhata · reports · advisor · insights"]
    Services["Authoritative Services\ntransactionService · financeService · inventoryService\nkhataService · insightsService · reportService\nadvisorService · sarvamService · indianUnits"]
  end

  subgraph External["External Managed Services"]
    SupaAuth["Supabase Auth\n(JWT Issuance & Refresh)"]
    SupaDB["Supabase PostgreSQL\n8 Tables + Row Level Security (RLS)\nStrict Per-Shop Isolation via auth.uid()"]
    Sarvam["Sarvam AI APIs\nSaaras STT · Sarvam-105B LLM\nBulbul TTS · Sarvam Translate"]
  end

  UI --> AuthCtx
  UI --> Mic
  UI -. "Static Shell" .-> SW
  AuthCtx -->|"Bearer JWT + Credentials"| AuthMW
  Mic -->|"Audio Blob + X-Voice-Language"| Routes
  AuthMW --> Routes
  Routes --> Services
  Services -->|"User-Scoped JWT"| SupaDB
  Routes --> SupaAuth
  Services -->|"Server-Side API Key"| Sarvam
```

## 2. Voice Transaction & Trust Pipeline

No voice or typed command is ever auto-saved, and the AI model never calculates totals, stock balances, or profits. Every entry passes through backend validation, explicit uncertainty highlighting, and user confirmation.

```mermaid
sequenceDiagram
  actor Owner as Shop Owner
  participant Browser as VoiceAssistantPage
  participant API as Express /api/voice/*
  participant Sarvam as Sarvam AI (Saaras + 105B + Bulbul)
  participant DB as Supabase PostgreSQL (RLS)

  Owner->>Browser: Press Microphone Button
  Note over Browser: Record real start timestamp (startedAt)
  Browser->>Browser: Capture audio via MediaRecorder
  Owner->>Browser: Tap Stop (or 30s auto-stop)
  Browser->>API: POST /api/voice/process (audio blob + Bearer JWT)
  API->>DB: Fetch shop products (with aliases) & Khata customers
  API->>Sarvam: Saaras STT (speech -> Marathi/Hindi/English transcript)
  Sarvam-->>API: Transcript + detected language
  API->>Sarvam: Sarvam-105B (structured extraction with local items/units)
  Sarvam-->>API: Candidate transaction items
  API->>API: Validate amounts/numbers against transcript,\nmatch product aliases & customers, flag uncertainties
  API-->>Browser: Transcript ("What I heard") + editable drafts + uncertainties

  Owner->>Browser: Review highlighted fields, resolve unknown items, edit if needed
  Owner->>Browser: Tap Confirm
  Browser->>API: POST /api/voice/confirm (drafts + transcript + startedAt)
  API->>API: Compute real voiceDurationMs (savedAt - startedAt)\nValidate stock & Khata constraints
  API->>DB: Save sale/purchase/expense/payment,\nupdate product stock & customer balance,\nwrite audit row (source, transcript, voice_duration_ms)
  DB-->>API: Confirmed records
  API-->>Browser: Saved summary + voiceDurationMs + confirmationSpeechText
  Browser->>API: POST /api/voice/tts (optional spoken confirmation)
  API->>Sarvam: Bulbul TTS (preferred language)
  Sarvam-->>API: Base64 audio
  API-->>Browser: Play confirmation audio & refresh Dashboard/Today
```

## 3. Authentication & Per-Shop Isolation Flow

```mermaid
flowchart LR
  User["Logged-in Shop Owner"] -->|"POST /api/auth/login"| AuthRoute["server/routes/auth.ts"]
  AuthRoute -->|"access_token (JSON)\nrefresh_token (HttpOnly SameSite cookie)"| Browser["React AuthContext"]
  Browser -->|"Authorization: Bearer <access_token>"| MW["requireAuth (server/middleware/auth.ts)"]
  MW -->|"supabase.auth.getUser(token)"| SupaAuth["Supabase Auth"]
  MW -->|"createUserSupabaseClient(token)"| ScopedClient["Per-Request Supabase Client"]
  ScopedClient -->|"PostgreSQL RLS checks\npublic.user_owns_shop(shop_id)"| DB["Only Owner's Shop Rows"]
```

## 4. Key Architectural Invariants

1. **Zero Client Secrets**: `SARVAM_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are read strictly in `config/env.ts` on the server.
2. **Backend-Only Financial Math**: Today's sales, purchases, expenses, COGS-based estimated gross profit, inventory valuation, Khata receivables, proactive insights, and voice speed averages are computed strictly in backend services from stored PostgreSQL rows.
3. **Human-in-the-Loop Voice Safety**: Uncertain amounts, transcript-number mismatches, unknown products, and ambiguous customers lock the Confirm button until explicitly reviewed or resolved by the shop owner.
4. **Honest Offline Handling**: The Workbox service worker caches only the static app shell and Google Fonts (`navigateFallbackDenylist: [/^\/api\//]`). When offline, `OfflineBanner` clearly informs the user that an internet connection is required for voice recording and saving transactions.
