# Security Policy & Zero-Leak Threat Model

SplitFair AI is engineered around the **Zero-Knowledge Server & Client Isolation Principle**, protecting user credentials, financial identifiers, and application integrity across both client and server trust boundaries.

---

## 1. Threat Model & Mitigation Matrix

| Threat Vector | Severity | Mitigation Architecture | Verification |
| :--- | :--- | :--- | :--- |
| **API Key Exposure in Browser** | Critical | `process.env.GEMINI_API_KEY` is read strictly on the server in `api/parse-expenses.ts` / `server.ts`. Never prefixed with `VITE_`, never bundled into frontend JavaScript, and never returned in responses. | Secret scan & server-only imports |
| **PII Leakage to Third-Party AI** | High | **Stage 1 Local Privacy Firewall (`src/utils/piiSanitizer.ts`)**: Deterministic in-browser masking of Indian UPI handles (`@okaxis`, `@ybl`, `@upi`, etc.), `+91`/10-digit mobile numbers, email addresses, IFSC codes, and 12-digit UTR/bank account numbers into reversible ephemeral tokens (`[UPI_1]`, `[PHONE_1]`, `[UTR_1]`) **before** any network request. | `tests/piiSanitizer.test.ts` & `tests/expenseAgent.test.ts` |
| **Cross-Site Scripting (XSS)** | High | Zero usage of `dangerouslySetInnerHTML`, `innerHTML`, or `document.write`. Client (`stripHtmlTags`) and server (`sanitizeServerInput`) both strip `<script>`, `<iframe>`, HTML tags, `javascript:` URIs, and inline event handlers. Dynamic UPI deep links are scheme-validated (`upi://pay?`). | `tests/piiSanitizer.test.ts` |
| **Oversized Payload / API Abuse** | Medium | Request body capped at `256kb` in `server.ts`, raw expense text capped at `<= 8,000` characters (`413` rejection), and bounded per-IP sliding-window rate limiting (`30 req/min`, HTTP `429` + `Retry-After`) in `api/_rateLimiter.ts`. | `tests/apiParseExpenses.test.ts` |
| **Spreadsheet Formula Injection** | Medium | CSV exports prefix leading `=`, `+`, `-`, `@` characters with a safe quote escape in `src/utils/exportLedger.ts`. | `tests/apiParseExpenses.test.ts` |
| **Error & Stack Trace Leakage** | Medium | All server catch paths return sanitized user-safe fallback signals without stack traces, hostnames, or SDK error internals. | `tests/apiParseExpenses.test.ts` |
| **Clickjacking & MIME Sniffing** | Medium | HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`) enforced in `server.ts` and `vercel.json` (`X-Frame-Options: DENY`, `frame-ancestors 'none'`). | `vercel.json` & `server.ts` |

---

## 2. Client-Side PII Masking Flow

1. **HTML/XSS Neutralization**: `stripHtmlTags()` strips active script tags, markup, and event attributes locally.
2. **Deterministic Tokenization**: `sanitizePII()` replaces UTRs, bank accounts, IFSC codes, Indian UPI VPAs, emails, and mobile numbers with indexed placeholders (`[UPI_1]`, `[PHONE_1]`, `[EMAIL_1]`, `[UTR_1]`).
3. **Ephemeral RAM Storage**: The reversible `tokenMap` remains strictly in browser React state/RAM—never sent over HTTP, never logged, and never persisted to `localStorage` or cookies.
4. **Local Rehydration**: After Stage 3 graph settlement, local UPI VPAs are correlated in browser memory to build `upi://pay?` intents and WhatsApp summaries.

---

## 3. Content Security Policy (CSP) & HTTP Headers

Production deployments via `vercel.json` enforce:

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self';
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(self)
```

---

## 4. Reporting Security Issues

If you discover a security concern, please open a private security advisory rather than a public issue. All reports are reviewed promptly.
