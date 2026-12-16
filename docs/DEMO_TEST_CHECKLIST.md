# Dukaan AI — Demo Test Checklist

Use this checklist to verify every demo scenario with real Supabase and Sarvam credentials before presenting or deploying.

---

## 0. Environment & Setup Pre-Flight

- [ ] `.env` has valid `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SARVAM_API_KEY`.
- [ ] [`supabase/schema.sql`](../supabase/schema.sql) has been executed cleanly in Supabase SQL Editor (including Sections 11 & 12 for audit log and voice speed columns).
- [ ] `GET /api/config/status` returns `supabaseReady: true` and `sarvamConfigured: true` (and does **not** expose any key values).
- [ ] App loads on desktop (`1280px+`) and mobile viewport (`375px` width) with zero horizontal scroll.

---

## 1. Auth, Onboarding & Multi-User RLS Isolation

- [ ] **Signup & Onboarding (User A)**: Sign up as User A, complete the step-by-step onboarding (Shop Name, Owner Name, Business Category, Preferred Language = Marathi, Currency = INR), and land on the Voice Assistant home screen (`/`).
- [ ] **Route Protection**: Open a private/incognito window and navigate directly to `/`, `/today`, `/dashboard`, `/inventory`, `/khata` — verify all redirect to `/login`.
- [ ] **Backend Token Verification**: Call `GET /api/shop/summary` without an `Authorization` header (or with a fake token) — verify HTTP `401`.
- [ ] **RLS Isolation (User B)**: Sign up as User B in a separate browser profile, complete onboarding, and verify User B sees **zero** products, sales, customers, or history created by User A.
- [ ] **Direct ID Probe**: Using User B's token, attempt `GET /api/khata/customers/<userA_customer_id>/history` or `PATCH /api/products/<userA_product_id>` — verify it is denied/not found.

---

## 2. Inventory & Local Aliases

- [ ] Add a product: `Sugar` with aliases `साखर, चीनी`, category `Groceries`, buy price `₹38`, sell price `₹44`, opening stock `25 kg`, low-stock threshold `5 kg`.
- [ ] Add a second low-stock product (e.g., `Toor Dal`, stock `2 kg`, threshold `5 kg`) — verify low-stock highlighting and filter chip work.
- [ ] Search by alias (`साखर` or `चीनी`) — verify `Sugar` appears.
- [ ] Update stock (`+5 kg`, `-2 kg`) and verify attempting to remove more than available stock returns a clear error rejecting negative stock.

---

## 3. Voice Assistant, Marathi-First Parsing, Trust & Speed Stat

- [ ] **Marathi Voice Sale**: On `/` (Voice Home), tap the large microphone button, speak `"आज २ किलो साखर ८८ रुपयांना विकली"` (or mixed speech), tap Stop.
  - [ ] Verify status transitions: `Listening…` -> `Understanding…` -> `Ready to confirm`.
  - [ ] Verify `"What I heard"` shows the transcript and `Sugar` matched via alias `साखर`.
  - [ ] Tap **Confirm** — verify celebration animation, toast with elapsed seconds (e.g. `· 6.4s`), optional Bulbul spoken Marathi confirmation, and `Sugar` stock decreased by `2 kg`.
- [ ] **Spoken Numbers Parsing**: Test spoken Marathi/Hindi/English numbers (e.g., `"पाचशे"`, `"दो सौ"`, `"five hundred"`) via voice or typed command box.
- [ ] **Uncertainty Highlighting**: Speak or type an entry missing an amount (e.g., `"३ किलो तांदूळ विकले"`) — verify the amount field is highlighted and **Confirm** stays disabled until reviewed/filled.
- [ ] **Unknown Product Flow**: Speak or type an item not in inventory — verify the 3 options appear: *Pick existing product*, *Add as new product*, or *Record as general item*.
- [ ] **Noisy Shop Fallback**: Submit a command using the always-visible **Typed command box** and verify the same review/confirm flow works without using the microphone.
- [ ] **Error Recovery**: Temporarily block microphone permission in browser settings and tap the mic — verify a plain-language error explains the next step and offers typed/manual fallback.
- [ ] **Speed Stat Check**: Navigate to `/dashboard` and verify the **Voice Speed** card displays the real average seconds (from pressing mic to saved) and sample count matching the voice entries you just recorded.

---

## 4. Udhaar / Khata Ledger & WhatsApp Reminder

- [ ] **Credit Sale (Voice or Manual)**: Record `"Ramesh ne 300 ka saman udhaar liya"` (confirm before saving).
  - [ ] Verify `/khata` shows `Ramesh` with `₹300` balance and **Total money to collect** updates.
- [ ] **Payment Received**: Record `"Ramesh ne 200 rupaye diye"` (confirm before saving).
  - [ ] Verify `Ramesh`'s balance drops to `₹100` and appears in his customer history.
- [ ] **Overpayment Guard**: Attempt to record a `₹500` payment when balance is `₹100` — verify backend rejects it cleanly.
- [ ] **WhatsApp Reminder**: Click **Send khata reminder** for `Ramesh` — verify the polite pre-filled message in the selected language opens cleanly.

---

## 5. Smart Billing, Reports & Manual Forms

- [ ] **Smart Billing (`/billing`)**: Select 2 products, adjust quantities, apply a `%` or flat `₹` discount, enter an optional customer name, save bill -> verify stock decreases and printable invoice renders cleanly.
- [ ] **Manual Sales / Purchases / Expenses (`/sales`, `/purchases`, `/expenses`)**: Add one manual entry on each page; confirm purchase increases stock, sale decreases stock, expense rejects `<= 0` amounts.
- [ ] **Reports (`/reports`)**: Switch between **Daily**, **Weekly**, and **Monthly**; verify charts and product performance table match database numbers; test **Export CSV** and **Export PDF**.

---

## 6. Today Screen, Dashboard, Proactive Insights & Spoken EOD Summary

- [ ] **Quick Today Screen (`/today`)**: Verify the three big animated numbers (**Today's Sales**, **Estimated Profit**, **Pending Khata**) match `/dashboard` with Indian comma formatting (`₹1,25,000`).
- [ ] **Dashboard (`/dashboard`)**: Verify greeting with owner name + date, all 6 KPI cards + **Voice Speed** stat, Sales Performance & Weekly Revenue charts, Recent Transactions, and auto-refresh after a new transaction.
- [ ] **Proactive Insights**: Verify stock runway days, restock-now items, weekday comparison (or honest "not enough data" message), best sellers, and oldest Khata dues all reflect real stored data.
- [ ] **End of Day Summary**: Tap **End of day summary** on `/today` or `/dashboard` — verify backend figures match today's totals, text is displayed on screen, and Bulbul reads it aloud in the selected language (or falls back gracefully to text if TTS fails).

---

## 7. AI Business Advisor & Language Switching

- [ ] **AI Business Advisor (`/advisor`)**: Tap suggestion chips (*"How much did I earn today?"*, *"Which products need restocking?"*) — verify every number in the reply matches the Dashboard and missing data is honestly acknowledged.
- [ ] **Voice Reply & Translation**: Tap the speaker icon on a reply (Bulbul TTS) and test translating a reply between Marathi, Hindi, and English.
- [ ] **Instant Language Switch**: In Settings (`/settings`) or header/More drawer, switch between **मराठी**, **हिन्दी**, and **English** — verify all labels, navigation, and Devanagari typography update immediately without reloading.

---

## 8. Audit History (Undo & Edit)

- [ ] Open `/history` — verify every saved entry shows its source (`Voice`, `Typed`, or `Manual`), original transcript (if voice/typed), and timestamp.
- [ ] **Edit** a saved entry and verify totals/stock recalculate cleanly.
- [ ] **Undo** a saved sale (or credit payment) and verify product stock (or Khata balance) is automatically restored.

---

## 9. Mobile-First Layout, PWA Install & Offline Notice

- [ ] On a mobile viewport (`375px`), verify the bottom navigation bar shows **Voice**, **Today**, **Khata**, **Stock**, and **More**, with comfortable `>= 44px` tap targets.
- [ ] Verify the **Install** button appears in Chromium/Android (or shows the Safari Share -> Add to Home Screen modal on iOS) and hides once launched in standalone mode.
- [ ] Toggle **Offline** in browser DevTools Network tab — verify the friendly offline banner appears in the active language stating that internet is needed for voice recording and saving transactions; toggle back **Online** and verify the reconnection toast appears.
