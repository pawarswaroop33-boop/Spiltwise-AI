# SplitFair AI — Autonomous, Privacy-First Group Expense & Dispute Resolver

> **Problem Statement Alignment**: *"Build Beyond AI: Engineer Secure, Intelligent and Autonomous Applications"*  
> **Chosen Vertical:** **Campus** (College Student Trips, Hostel/PG Flatmates & Campus Fest Outings)  
> **Live Application Link:** `<your-vercel-or-published-app-url>` *(Activate via AI Studio **Share / Deploy** or Vercel Import below)*

---

## 1. Project Overview

### Problem Identified
College students, hostel/PG flatmates, and campus club organizers coordinate group spending inside messy WhatsApp threads filled with irregular text (*"Priya paid 3200 for dinner, Rahul skipped"*, *"veg only"*), sensitive financial PII (UPI IDs, `+91` mobile numbers, UTRs), and floating-point split errors. Naive expense splitters either leak personal identifiers straight to third-party AI APIs, require tedious manual form entry for every receipt, fail completely offline, or generate up to $\frac{N(N-1)}{2}$ redundant peer-to-peer transfers.

### Target Audience
* **College & University Students:** Group trips, hackathon travel, and college fest/club outings.
* **Hostel & PG Flatmates:** Monthly shared rent, Wi-Fi, utilities, groceries, and maid bills with partial/subset splits.
* **Privacy-Conscious Indian UPI Users:** Groups sharing personal VPAs (`@okaxis`, `@ybl`, `@upi`) and payment proofs who want zero PII exposed to external LLM providers.

### Proposed Solution
**SplitFair AI** is an autonomous, privacy-first full-stack web application that converts unstructured group expense notes into mathematically verified, minimal-transfer UPI settlements. It enforces a **client-side Zero-Leak PII Firewall** before any network call, routes sanitized text through a **server-isolated structured AI agent** (`gemini-3.1-flash-lite`) with automatic **deterministic offline fallback**, computes optimal settlements via an **integer-paise $O(N \log N)$ `BinaryMaxHeap` Minimum-Cash-Flow solver**, and self-verifies exact accounting balance ($\sum \text{paid} === \sum \text{fairShare}$) before rendering accessible payment actions.

---

## 2. Approach & Logic (Workflows, Decision-Making & Rules)

SplitFair AI executes a 4-stage autonomous pipeline rather than acting as a passive LLM wrapper:

1. **Stage 1 — Local Zero-Leak PII Firewall (`src/utils/piiSanitizer.ts`)**
   * Runs deterministically in browser RAM before any HTTP request.
   * Strips HTML/XSS payloads (`stripHtmlTags`), then tokenizes Indian UPI VPAs (`@okaxis`, `@ybl`, `@upi`, `@paytm`), `+91`/10-digit mobile numbers, emails, IFSC codes, and 12-digit UTR/bank account numbers into reversible ephemeral tokens (`[UPI_1]`, `[PHONE_1]`, `[UTR_1]`).
2. **Stage 2 — Autonomous Expense & Rule Agent (`api/parse-expenses.ts`, `src/services/expenseAgent.ts`, `src/utils/localFallbackParser.ts`)**
   * Sends only PII-masked text (`<= 8,000` chars) to `POST /api/parse-expenses` behind a per-IP sliding-window rate limiter (`30 req/min`, HTTP `429`) and a 12-second upstream timeout.
   * Server reads `process.env.GEMINI_API_KEY` (never exposed to the client) and enforces a strict JSON `responseSchema` with responsible-AI non-fabrication instructions.
   * **Autonomous Decision & Fallback:** If the client hits a network error, `AbortController` timeout (8s), missing API key, or schema mismatch, `expenseAgent.ts` automatically falls back to `localFallbackParser.ts`, which resolves conditional rules (`"all except [Person]"`, `"veg only"`, `"custom split"`, exclusions) deterministically offline.
3. **Stage 3 — Integer-Paise $O(N \log N)$ Minimum-Cash-Flow Solver (`src/utils/settlementGraph.ts`)**
   * Converts all INR amounts into integer paise (`Math.round(amount * 100)`), eliminating IEEE-754 floating-point drift, and detects anomalies (duplicate items, zero/negative amounts, empty split sets).
   * Dual `BinaryMaxHeap` priority queues match the largest creditor and largest debtor in $O(\log N)$ per step, reducing up to $\frac{N(N-1)}{2}$ pairwise debts to at most $N - 1$ bilateral transfers.
4. **Stage 4 — Arithmetic Self-Verification & Local Rehydration**
   * Verifies `verifySettlementInvariant` ($\sum \text{paid} = \sum \text{fairShare}$) before rehydrating local UPI VPAs in browser memory into scheme-validated `upi://pay?` payment links, QR codes, and WhatsApp summaries.

---

## 3. System & Security Architecture Diagram

### ASCII Overview

```text
+-----------------------------------------------------------------------+
|                    BROWSER (Zero-Knowledge Boundary)                  |
|                                                                       |
|  Raw Notes / Chats                                                    |
|         |                                                             |
|         v                                                             |
|  [Stage 1] piiSanitizer.ts (stripHtmlTags + UPI/Phone/Email/UTR mask) |
|         |------------------------+                                    |
|         | Sanitized Text         | Ephemeral Token Map (RAM Only)     |
|         v                        |                                    |
|  [Stage 2] expenseAgent.ts       |                                    |
|         |  (AbortController)     |                                    |
+---------|------------------------|------------------------------------+
          | HTTPS POST /api/parse-expenses (Zero Raw PII on Wire)
          v
+-----------------------------------------------------------------------+
|              SERVER (api/parse-expenses.ts + rateLimiter.ts)          |
|  - Enforces CSP, security headers & 30 req/min per-IP rate limit      |
|  - Validates <= 8,000 chars, strips XSS & guards 12s AI timeout       |
|  - Reads process.env.GEMINI_API_KEY -> strict JSON responseSchema     |
+---------|-------------------------------------------------------------+
          | Structured JSON (or fallbackRequired signal)
          v
+-----------------------------------------------------------------------+
|                 BROWSER RECONCILIATION & ACCESSIBLE UI                |
|  - Runtime Schema Guard -> Auto Fallback (localFallbackParser.ts)     |
|  - [Stage 3] settlementGraph.ts: BinaryMaxHeap O(N log N) Solver      |
|  - [Stage 4] verifySettlementInvariant (∑ paid === ∑ fairShare)       |
|  - Rehydrates Local UPI Links -> TransferDistributionCard / Audit UI  |
+-----------------------------------------------------------------------+
```

### Mermaid Flowchart

```mermaid
flowchart TD
    subgraph Browser["Client Browser (Zero-Knowledge Boundary)"]
        Input["Raw Group Notes / WhatsApp Chat"] --> Stage1["Stage 1: stripHtmlTags & sanitizePII"]
        Stage1 --> TokenRAM[("Ephemeral Token Map\n(Browser RAM Only)")]
        Stage1 --> Masked["Masked Text ([UPI_1], [PHONE_1], [UTR_1])"]
    end

    subgraph Server["Server-Side Isolation (api/parse-expenses.ts)"]
        Masked -->|"POST /api/parse-expenses"| Guard["Rate Limit + <= 8,000 chars + XSS Strip"]
        Guard --> Gemini["@google/genai (process.env.GEMINI_API_KEY)\nStrict JSON responseSchema"]
    end

    subgraph Reconcile["Autonomous Client Verification"]
        Gemini --> Validator{"Valid Schema & Online?"}
        Validator -->|"Yes"| Stage3["Stage 3: BinaryMaxHeap O(N log N) Graph"]
        Validator -->|"Timeout / Offline"| Fallback["localFallbackParser.ts\n(Veg Only / Exclusions)"]
        Fallback --> Stage3
        Stage3 --> Verify["Stage 4: Verify ∑ paid === ∑ fairShare"]
        TokenRAM --> UI["Accessible Settlement UI & Local UPI Links"]
        Verify --> UI
    end
```

---

## 4. $O(N \log N)$ Integer-Paise Settlement Proof

Let $E$ be the number of expenses and $N$ be the number of unique participants.

1. **Integer-Paise Invariant:** Every expense amount $a_e$ is converted to integer paise $P_e = \text{round}(a_e \times 100)$. When split among $k$ consumers, each receives $q = \lfloor P_e / k \rfloor$ paise, and the remainder $r = P_e \bmod k$ distributes $+1$ paisa to each of the first $r$ consumers:
   $$\sum_{i=1}^{k} \text{share}_i = kq + r = P_e \implies \sum_{p=1}^{N} \text{paid}_p = \sum_{p=1}^{N} \text{fairShare}_p \implies \sum_{p=1}^{N} \text{net}_p = 0.$$
2. **Upper Bound on Transfers:** Each greedy iteration settles $s = \min(c_{\max}, |d_{\max}|)$ paise between the largest creditor and largest debtor, strictly clearing at least one participant. Because the final step clears both remaining accounts simultaneously, at most $N - 1$ transfers are ever produced.
3. **Complexity:** `Map<string, number>` accumulation runs in $O(E \cdot K)$ where $K \le N$. Dual `BinaryMaxHeap` priority queues perform $O(\log N)$ `push`/`pop` operations across at most $N - 1$ steps, yielding $O(N \log N)$ settlement efficiency with $O(N)$ auxiliary space.

---

## 5. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript (`strict: true`), Tailwind CSS v4, Motion (`reducedMotion="user"`), Lucide React |
| **Backend & Security** | Node.js, Express, `api/rateLimiter.ts` (sliding window), HTTP CSP & security headers (`server.ts`, `vercel.json`) |
| **AI & NLP** | `@google/genai` (`gemini-3.1-flash-lite`, strict `responseSchema`), deterministic local rule/regex fallback parser |
| **Build & Bundling** | Vite 8 (Rolldown vendor chunking & lazy-loaded modals), `tsx` |
| **Testing & Accessibility** | Vitest 5, React Testing Library, `jsdom`, `axe-core` (WCAG 2.1 AA audit) |

---

## 6. How It Works (Main Features & Usage)

1. **Create or Load a Group:** Pick a campus/trip benchmark (*Goa Weekend Trip*, *Pune 4-Flatmate Monthly Bills*, *College Fest Outing*) or click **New event/trip** to define a custom event name, members, and optional bills.
2. **Paste & Process Bills:** Switch to **Paste / Import**, paste raw WhatsApp notes (including phone numbers, UPI IDs, `"all except Rahul"`, `"veg only"`), and inspect the **Privacy Shield Banner** (`View Masked`) to verify raw PII stays strictly in browser RAM.
3. **Manage & Split Bills:** Open **Manage Expenses** to add line items inline, toggle member participation chips, filter via debounced search, and click **Split Bill** to recompute optimal settlements instantly.
4. **Settle & Audit:** Under **Distribution**, view minimal **Who Pays Whom** transfers, launch `upi://pay?` intents or QR dialogs, mark transfers **Paid**, copy formatted **WhatsApp** summaries, inspect per-person itemized ledgers, or export formula-safe **CSV** / **JSON** reports.
5. **Accessible Navigation:** Supports swipe left/right tab gestures, browser **Back** history, skip-to-content link, `aria-live="polite"` status updates, keyboard focus traps inside all modals, and `prefers-reduced-motion`.

---

## 7. Modular Repository Structure

```text
├── api/
│   ├── parse-expenses.ts        # Server-isolated Gemini endpoint (<= 8000 chars, 12s timeout, strict schema)
│   └── _rateLimiter.ts          # Bounded sliding-window per-IP rate limiter (ignored by Vercel router)
├── server.ts                    # Express + Vite server with CSP, security headers & rate limiting
├── src/
│   ├── types/
│   │   └── expense.ts           # Strict TS interfaces (ExpenseItem, PersonAudit, PiiRedactionResult...)
│   ├── hooks/
│   │   ├── useExpenseWorkspace.ts # Workspace orchestration, history/swipe nav & pipeline state
│   │   └── useFocusTrap.ts      # WCAG 2.1 AA modal focus trap, Escape & focus restoration
│   ├── utils/
│   │   ├── piiSanitizer.ts      # Stage 1 PII masker (UPI, +91, email, 12-digit UTR) + stripHtmlTags
│   │   ├── settlementGraph.ts   # Stage 3 Integer-paise BinaryMaxHeap O(N log N) cash-flow solver
│   │   ├── localFallbackParser.ts # Deterministic offline rule & exclusion parser
│   │   └── exportLedger.ts      # CSV (formula-injection protected) & JSON report exporters
│   ├── services/
│   │   └── expenseAgent.ts      # Autonomous client orchestrator (AbortController + verification)
│   ├── components/
│   │   ├── Header.tsx           # Semantic header/nav, back history, spring tab switcher
│   │   ├── PrivacyShieldBanner.tsx # aria-live="polite" local PII protection indicator & modal
│   │   ├── ExpenseInputPanel.tsx # Accessible paste/import console with 8000-char guard
│   │   ├── TransferDistributionCard.tsx # Who-Pays-Whom cards, Mark Paid, safe UPI links, QR modal
│   │   ├── ExpenseManagerTable.tsx # Inline bill manager, debounced search, Split Bill CTA
│   │   ├── PersonAuditLedger.tsx # Searchable WCAG 2.1 AA audit table with drawers
│   │   ├── NewTripModal.tsx     # Lazy-loaded accessible custom event/trip creation modal
│   │   └── ErrorBoundary.tsx    # Fault-tolerant React error boundary
│   ├── data/
│   │   └── sampleScenarios.ts   # Benchmark scenarios (Goa Trip, Pune Flatmates, College Fest)
│   └── App.tsx                  # Top-level container with landmarks & MotionConfig reduced-motion
├── tests/
│   ├── piiSanitizer.test.ts     # UPI, phone, email, UTR, XSS & restoration unit tests
│   ├── settlementGraph.test.ts  # Cyclic debts, paise precision, anomalies & WhatsApp summary tests
│   ├── expenseAgent.test.ts     # Offline rules, schema validation, zero-leak fetch & timeout tests
│   ├── apiParseExpenses.test.ts # Express HTTP socket, rate limiter, CSV injection & 500-user scale tests
│   └── uiAccessibility.test.tsx # E2E bill-to-split workflow, focus-trap nav & axe-core WCAG 2.1 AA tests
├── SECURITY.md                  # Threat model, rate limiting & CSP policy
├── vercel.json                  # Production HTTP security headers
└── .env.example                 # Safe environment variable template
```

---

## 8. Deployment Instructions (Running Locally)

```bash
# 1. Clone the repository and install dependencies
npm install

# 2. Configure optional server-side Gemini key (app also runs 100% offline without a key)
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=<your-api-key> (never commit .env)

# 3. Start full-stack dev server on http://localhost:3000
npm run dev

# 4. Run full offline Vitest suite (41 tests across 5 suites, zero external API calls)
npm test

# 5. Run strict TypeScript check & production build
npm run typecheck
npm run build
npm start
```

---

## 9. Assumptions & Limitations

* **Currency Normalization:** Calculations and UPI deep links (`cu=INR`) operate in Indian Rupees (₹) with integer-paisa precision; multi-currency FX conversion is outside current scope.
* **Ephemeral Client Privacy:** By design, raw PII token maps and trip edits stay in browser RAM (never persisted to external databases or third-party servers) to uphold zero-knowledge privacy; refreshing the page resets unsaved sessions unless exported via **Export CSV** / **Export JSON** or copied via **WhatsApp Summary**.
* **Unambiguous Natural Language:** While `gemini-3.1-flash-lite` and the deterministic offline fallback handle common chat shorthand (`"paid by"`, `"veg only"`, `"all except"`), highly ambiguous or multi-payer split lines default to flagging an anomaly for one-click review in **Manage Expenses**.
* **In-Memory Rate Limiting:** The built-in `api/_rateLimiter.ts` sliding window guards single-instance Node/Express deployments cleanly; multi-region serverless clusters should pair it with an edge/Redis store for global quota sharing.

---

## 10. Live Deployment & Public Link Setup

* **Option A — Deploy on Vercel (Public Link for Evaluators):**
  1. Push this repository to GitHub.
  2. Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Vite**).
  3. Add optional `GEMINI_API_KEY` in **Project Settings → Environment Variables** (never prefix with `VITE_`).
  4. Click **Deploy** and paste your `https://<project>.vercel.app` URL here.
* **Option B — Publish via AI Studio:** Click **Share / Deploy** in the top bar of AI Studio to activate your public Cloud Run preview URL before submitting.
