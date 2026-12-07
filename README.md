# SplitFair AI — Autonomous, Privacy-First Group Expense & Dispute Resolver

> **Problem Statement Alignment**: *"Build Beyond AI: Engineer Secure, Intelligent and Autonomous Applications"*

SplitFair AI transforms chaotic group trip chats, flatmate monthly bills, and conditional expense rules into mathematically optimal, dispute-free settlements—combining a **zero-leak local privacy firewall**, a **server-isolated structured AI parsing agent**, an **integer-paise $O(N \log N)$ Minimum-Cash-Flow graph solver**, and **100% offline fallback resilience**.

---

## 1. 4-Stage Autonomous Pipeline ("Build Beyond AI")

1. **Stage 1 — Local Zero-Leak PII Firewall (`src/utils/piiSanitizer.ts`)**
   Runs deterministically in browser RAM before any network call. Strips HTML/XSS payloads (`stripHtmlTags`) and masks Indian UPI IDs (`@okaxis`, `@ybl`, `@upi`, `@paytm`), `+91`/10-digit phone numbers, email addresses, IFSC codes, and 12-digit UTR/bank account numbers into reversible local tokens (`[UPI_1]`, `[PHONE_1]`, `[UTR_1]`).
2. **Stage 2 — Autonomous Expense & Rule Agent (`api/parse-expenses.ts`, `src/services/expenseAgent.ts`, `src/utils/localFallbackParser.ts`)**
   Calls the server-isolated `@google/genai` (`gemini-3.1-flash-lite`) endpoint with strict JSON `responseSchema`, `<= 8,000` character cap, and `AbortController` timeout. Validates every extracted item at runtime and automatically falls back to the deterministic local NLP/regex parser (supporting `Veg Only`, `Custom Split`, and participant exclusions) whenever offline, timed out, or unconfigured.
3. **Stage 3 — Integer-Paise $O(N \log N)$ Minimum-Cash-Flow Engine (`src/utils/settlementGraph.ts`)**
   Converts all INR amounts to integer paise (`Math.round(amount * 100)`) and uses `Map<string, number>` lookups to eliminate floating-point drift, distribute indivisible paisa remainders deterministically, and reduce up to $\frac{N(N-1)}{2}$ pairwise debts to at most $N - 1$ bilateral transfers.
4. **Stage 4 — Arithmetic Self-Verification & Accessible Settlement Dashboard (`src/App.tsx`, `src/components/*`)**
   Verifies the accounting invariant $\sum \text{paid} = \sum \text{fairShare}$ ($\sum \text{netBalance} = 0$) before rehydrating local UPI links, QR payment cards, WhatsApp summaries, debounced bill management, and WCAG 2.1 AA audit tables.

---

## 2. System & Security Architecture Diagram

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
|                 SERVER (api/parse-expenses.ts + server.ts)            |
|  - Validates <= 8,000 chars & strips XSS                              |
|  - Reads process.env.GEMINI_API_KEY (never exposed to browser)        |
|  - Calls @google/genai with strict JSON responseSchema                |
+---------|-------------------------------------------------------------+
          | Structured JSON (or fallbackRequired signal)
          v
+-----------------------------------------------------------------------+
|                 BROWSER RECONCILIATION & ACCESSIBLE UI                |
|  - Runtime Schema Guard -> Auto Fallback (localFallbackParser.ts)     |
|  - [Stage 3] settlementGraph.ts: Integer-Paise O(N log N) Graph       |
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
        Masked -->|"POST /api/parse-expenses"| Guard["Validate <= 8,000 chars & Sanitize"]
        Guard --> Gemini["@google/genai (process.env.GEMINI_API_KEY)\nStrict JSON responseSchema"]
    end

    subgraph Reconcile["Autonomous Client Verification"]
        Gemini --> Validator{"Valid Schema & Online?"}
        Validator -->|"Yes"| Stage3["Stage 3: O(N log N) Integer-Paise Graph"]
        Validator -->|"Timeout / Offline"| Fallback["localFallbackParser.ts\n(Veg Only / Exclusions)"]
        Fallback --> Stage3
        Stage3 --> Verify["Stage 4: Verify ∑ paid === ∑ fairShare"]
        TokenRAM --> UI["Accessible Settlement UI & Local UPI Links"]
        Verify --> UI
    end
```

---

## 3. $O(N \log N)$ Integer-Paise Settlement Proof

Let $E$ be the number of expenses and $N$ be the number of unique participants.

1. **Integer-Paise Invariant**: Every expense amount $a_e$ is converted to integer paise $P_e = \text{round}(a_e \times 100)$. When split among $k$ consumers, each receives $q = \lfloor P_e / k \rfloor$ paise, and the remainder $r = P_e \bmod k$ distributes $+1$ paisa to each of the first $r$ consumers. Hence:
   $$\sum_{i=1}^{k} \text{share}_i = kq + r = P_e \implies \sum_{p=1}^{N} \text{paid}_p = \sum_{p=1}^{N} \text{fairShare}_p \implies \sum_{p=1}^{N} \text{net}_p = 0.$$
2. **Upper Bound on Transfers**: Partition non-zero net balances into creditors $C$ ($\text{net}_i > 0$) and debtors $D$ ($\text{net}_j < 0$). Each greedy iteration settles $s = \min(c_{\max}, |d_{\max}|)$ paise between the largest creditor and largest debtor, strictly eliminating at least one participant from $C \cup D$. Since $|C| + |D| \le N$ and the final step clears both remaining accounts simultaneously, at most $N - 1$ transfers are produced.
3. **Complexity**: `Map<string, number>` accumulation runs in $O(E \cdot K)$ where $K \le N$. Greedy creditor/debtor matching uses dual `BinaryMaxHeap` priority queues ($O(\log N)$ per `push`/`pop`), guaranteeing true $O(N \log N)$ settlement efficiency with $O(N)$ auxiliary space.

---

## 4. Modular Repository Structure

```text
├── api/
│   ├── parse-expenses.ts        # Server-isolated Gemini endpoint (<= 8000 chars, strict schema)
│   └── rateLimiter.ts           # Bounded sliding-window per-IP rate limiter (zero memory leak)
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
│   │   ├── TransferDistributionCard.tsx # Who-Pays-Whom cards, safe UPI links, QR modal
│   │   ├── ExpenseManagerTable.tsx # Inline bill manager, debounced search, Split Bill CTA
│   │   ├── PersonAuditLedger.tsx # Searchable WCAG 2.1 AA audit table with drawers
│   │   ├── NewTripModal.tsx     # Accessible custom event/trip creation modal
│   │   └── ErrorBoundary.tsx    # Fault-tolerant React error boundary
│   ├── data/
│   │   └── sampleScenarios.ts   # Benchmark scenarios (Goa Trip, Pune Flatmates, College Fest)
│   └── App.tsx                  # Clean top-level container with semantic landmarks
├── tests/
│   ├── piiSanitizer.test.ts     # UPI, phone, email, UTR, XSS & restoration unit tests
│   ├── settlementGraph.test.ts  # Cyclic debts, paise precision, anomalies & WhatsApp summary tests
│   ├── expenseAgent.test.ts     # Offline rules, schema validation, zero-leak fetch & timeout tests
│   ├── apiParseExpenses.test.ts # API handler validation, rate limiter, CSV injection & 500-user scale tests
│   └── uiAccessibility.test.tsx # React DOM, focus-trap keyboard nav & axe-core WCAG 2.1 AA tests
├── SECURITY.md                  # Threat model, rate limiting & CSP policy
├── vercel.json                  # Production HTTP security headers
└── .env.example                 # Safe environment variable template
```

---

## 5. Local Setup & Verification

```bash
# 1. Install dependencies
npm install

# 2. Configure optional server-side Gemini key
cp .env.example .env
# Add GEMINI_API_KEY=<your-key> inside .env (never commit .env)

# 3. Start full-stack dev server on http://localhost:3000
npm run dev

# 4. Run offline Vitest suite (zero external API calls required)
npm test

# 5. Run strict TypeScript check & production build
npm run typecheck
npm run build
```
