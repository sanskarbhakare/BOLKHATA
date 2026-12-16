# Dukaan AI — API Routes Reference

All backend routes are mounted under `/api` in [`server/app.ts`](../server/app.ts). Unless marked **Public**, every endpoint requires a valid Supabase JWT in `Authorization: Bearer <access_token>` verified by `requireAuth` (`server/middleware/auth.ts`), and executes database queries using a user-scoped Supabase client subject to PostgreSQL Row Level Security (RLS).

## 1. System & Configuration (`server/routes/config.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness check (`{ ok: true, service, timestamp }`). |
| `GET` | `/api/config/status` | Public | Returns boolean readiness flags (`sarvamConfigured`, `supabaseReady`, configured Sarvam model names). Never returns secret key values. |

## 2. Authentication (`server/routes/auth.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | Public | Registers a new user via Supabase Auth, creates/syncs profile, sets HttpOnly refresh cookie, returns access token + user/shop state. |
| `POST` | `/api/auth/login` | Public | Signs in with email/password, sets HttpOnly refresh cookie, returns access token + user/shop state. |
| `POST` | `/api/auth/refresh` | CSRF + Cookie | Exchanges the HttpOnly refresh cookie for a fresh Supabase access token. |
| `POST` | `/api/auth/logout` | CSRF | Clears the HttpOnly refresh cookie. |
| `GET` | `/api/auth/me` | Bearer JWT | Returns the authenticated user's profile, owned shop, and onboarding status. |

## 3. Shop & Dashboard Summary (`server/routes/shop.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/shop/onboarding` | Bearer JWT | Saves onboarding details (shop name, owner name, category, preferred language, currency) and marks onboarding complete. |
| `PATCH` | `/api/shop` | Bearer JWT | Updates shop details (name, owner name, category, language, currency, address, GSTIN). |
| `GET` | `/api/shop/summary` | Bearer JWT | Computes all Dashboard & Today KPIs on the backend: today's sales/purchases/expenses, COGS-based estimated gross profit, inventory value, pending Khata, low-stock products, 14-day sales performance, 7-day weekly revenue, recent transactions, activity summary, and real `voiceSpeedStats` (average mic-press-to-saved speed). |

## 4. Inventory (`server/routes/inventory.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/products` | Bearer JWT | Lists active shop products with optional `search`, `category`, and `lowStockOnly` filters, plus computed inventory valuation. |
| `POST` | `/api/products` | Bearer JWT | Adds a new product (name, category, aliases, purchase/selling price, opening stock, unit, low-stock threshold). |
| `PATCH` | `/api/products/:id` | Bearer JWT | Updates product metadata, aliases, prices, unit, or threshold. |
| `POST` | `/api/products/:id/stock` | Bearer JWT | Adjusts stock (`add`, `remove`, or `set`), rejecting negative resulting stock. |
| `DELETE` | `/api/products/:id` | Bearer JWT | Soft-deletes/deactivates a product from the shop catalog. |

## 5. Sales, Purchases, Expenses & Audit History (`server/routes/ledger.ts`, `server/routes/transactions.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/sales` | Bearer JWT | Lists shop sales records. |
| `POST` | `/api/sales` | Bearer JWT | Creates a sale (or Smart Bill with discount & invoice number), decrements product stock (rejects negative stock), increments customer Khata if `paymentMethod === 'credit'`, and logs an audit transaction. |
| `PATCH` | `/api/sales/:id` | Bearer JWT | Edits an existing sale and reconciles stock, Khata balance, and ledger entry. |
| `DELETE` | `/api/sales/:id` | Bearer JWT | Deletes a sale and restores product stock & Khata balance. |
| `GET` | `/api/purchases` | Bearer JWT | Lists shop purchase records. |
| `POST` | `/api/purchases` | Bearer JWT | Creates a purchase, increments product stock, and logs an audit transaction. |
| `PATCH` | `/api/purchases/:id` | Bearer JWT | Edits a purchase and reconciles stock and ledger entry. |
| `DELETE` | `/api/purchases/:id` | Bearer JWT | Deletes a purchase and reverses stock addition (rejects negative resulting stock). |
| `GET` | `/api/expenses` | Bearer JWT | Lists shop expense records. |
| `POST` | `/api/expenses` | Bearer JWT | Records an expense (category, description, positive amount, payment method) and logs an audit transaction. |
| `PATCH` | `/api/expenses/:id` | Bearer JWT | Edits an existing expense and updates the audit transaction. |
| `DELETE` | `/api/expenses/:id` | Bearer JWT | Deletes an expense and its audit transaction. |
| `GET` | `/api/transactions/history` | Bearer JWT | Returns the full audit log (`source`, `original_transcript`, timestamps, linked editable records) with optional `source` (`voice`, `typed`, `manual`), `type`, and `limit` filters. |
| `POST` | `/api/transactions/undo-last` | Bearer JWT | Undoes the most recent transaction and restores related inventory stock and customer Khata balance. |
| `DELETE` | `/api/transactions/:id` | Bearer JWT | Undoes a specific transaction by audit row ID and restores stock/Khata balance. |
| `POST` | `/api/transactions/preview` | Bearer JWT | Validates a candidate transaction payload without saving it. |

## 6. Voice Assistant & Sarvam AI (`server/routes/voice.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/voice/process` | Bearer JWT | Accepts raw recorded audio (`audio/webm`, `audio/mp4`, `audio/ogg`, `audio/wav`), calls Sarvam Saaras STT, extracts structured items via Sarvam-105B with Marathi/Hindi/English local items/units/numbers, matches product aliases & customers, and flags uncertainties. |
| `POST` | `/api/voice/text` | Bearer JWT | Typed-command fallback running the same Sarvam-105B extraction, alias matching, and uncertainty validation pipeline without audio. |
| `POST` | `/api/voice/confirm` | Bearer JWT | Persists user-confirmed (and optionally edited) voice/typed entries into sales/purchases/expenses/Khata payments, computes real `voiceDurationMs` from `startedAt` to save time, and returns localized `confirmationSpeechText`. |
| `POST` | `/api/voice/tts` | Bearer JWT | Synthesizes spoken audio via Sarvam Bulbul TTS (`mr`, `hi`, or `en`) and returns base64 audio. |
| `POST` | `/api/voice/translate` | Bearer JWT | Translates text between Marathi, Hindi, and English via the Sarvam Translation API. |

## 7. Udhaar / Khata Ledger (`server/routes/khata.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/khata` | Bearer JWT | Lists all customers with balances plus total money to collect. |
| `POST` | `/api/khata/customers` | Bearer JWT | Adds a new Khata customer (name, optional phone, address, opening balance, notes). |
| `GET` | `/api/khata/customers/:id/history` | Bearer JWT | Returns a customer's profile, totals, and chronological udhaar/payment history. |
| `POST` | `/api/khata/payments` | Bearer JWT | Records an udhaar payment received, decreases customer `credit_balance` (rejecting overpayment), and logs a `credit_payment` audit row. |
| `DELETE` | `/api/khata/payments/:id` | Bearer JWT | Reverses a recorded udhaar payment and restores the customer's balance. |

## 8. Reports, AI Advisor & Proactive Insights (`server/routes/reports.ts`, `server/routes/advisor.ts`, `server/routes/insights.ts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/reports` | Bearer JWT | Returns backend-computed `daily`, `weekly`, or `monthly` sales trends, expense breakdown, product performance, and estimated profit (`?period=daily\|weekly\|monthly`). |
| `POST` | `/api/advisor/chat` | Bearer JWT | Queries real shop figures from Supabase first, passes only grounded numbers to Sarvam-105B, and replies in the user's preferred language (`mr`, `hi`, or `en`). |
| `GET` | `/api/insights` | Bearer JWT | Computes backend-only proactive insights (estimated stock runway days, restock-now list, today vs same weekday last week, top sellers this week, pending Khata & oldest dues). Optional `?polish=1&language=mr\|hi\|en` lets Sarvam-105B rephrase grounded text without altering figures. |
| `POST` | `/api/insights/eod-summary` | Bearer JWT | Builds a spoken End-of-Day summary strictly from today's backend metrics (sales, profit, purchases, expenses, pending Khata, restock items) and synthesizes audio via Sarvam Bulbul TTS with automatic text-only fallback. |
