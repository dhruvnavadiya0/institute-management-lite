# ClassDesk — Codebase QA Audit & Upgrade Plan (Phase 1)

**Target:** ClassDesk (Institute Management Lite)  
**Database:** Neon PostgreSQL (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direct)  
**AI:** Google Gemini (`gemini-2.5-flash` primary) + optional local Ollama (`qwen2.5:3b`, disabled on Vercel)

## 1. Audit Findings

### 1.1 Architecture & Database Integrity
- **Strengths:**
  - All persistence runs through Neon PostgreSQL (`lib/db/pool.ts`) with versioned migrations (`db/migrations/001_init_schema.sql`, `002_functions.sql`).
  - Composite `(workspace_id, id)` foreign keys enforce tenant isolation at the schema level.
  - Atomic PL/pgSQL functions (`admit_student`, `save_attendance`, `record_payment`, `void_payment`, `get_dashboard_metrics`) use `FOR UPDATE` locks, `idempotency_key` deduplication, overpayment checks, and append-only `audit_events`.
  - No runtime JSON or `/tmp` storage remains.
- **Gaps Found:**
  - `POST /api/payments` and `POST /api/payments/:id/void` work via PostgreSQL RPCs, and `tests/integration/neon-db.test.mjs` covers admission, attendance upsert, and partial payment, but does not yet test **enquiry conversion**, **void_payment** exclusion from `v_fee_balances`/`get_dashboard_metrics`, or **staff-forbidden** `void_payment` enforcement.

### 1.2 Authentication & Authorization
- **Strengths:**
  - `scrypt` password hashing (`lib/auth/password.ts`) + HMAC-SHA256 signed HTTP-only cookies (`lib/auth/session.ts`).
  - Sliding-window rate limiting on `POST /api/auth/login` and `POST /api/ai/ask` (`lib/api/rate-limit.ts`).
  - Admin-only UI controls hidden from `staff` via `useWorkspaceRole()`.
  - Login page already displays `"Demo Sign-In"` and fictional demonstration data notice.
- **Gaps Found:**
  - None in core RBAC; unit tests should explicitly verify `createSessionToken`, `verifySessionToken` (valid + tampered), `hashPassword`/`verifyPassword`, and Zod form schemas.

### 1.3 AI Assistant Reliability
- **Strengths:**
  - Strictly read-only intent classification (`lib/ai/intent-schema.ts`) mapped to parameterized PostgreSQL queries (`lib/ai/query-handlers.ts`).
  - Gemini uses `@google/genai` `responseSchema` and clean `429` handling (`lib/ai/gemini.ts`).
- **Gaps Found:**
  - Optional local Ollama (`qwen2.5:3b`) support was previously removed; Phase 5 requires preserving optional Ollama support for **local development only** while **never** attempting to call `localhost` Ollama when running on Vercel (`process.env.VERCEL === "1"` / `VERCEL_ENV`).

### 1.4 UI / UX Polish
- **Strengths:**
  - Flat SaaS design without gradients or emojis, smooth CSS micro-animations, `Skeleton` loading states across all dashboard pages, and `tabular-nums` INR formatting.
- **Gaps Found:**
  - Sensitive archive/restore actions on **Students** (`students/[id]/page.tsx`), **Courses** (`courses/page.tsx`), and **Batches** (`batches/page.tsx`) currently execute immediately on click without a confirmation modal (unlike **Payment Void**, which already has a confirmation modal).

## 2. Implementation Plan

1. **Phases 2–3 (Auth, Validation & DB Integrity):** Verify all RBAC boundaries, expand unit tests for auth/validation/calculations, and expand `tests/integration/neon-db.test.mjs` to cover enquiry conversion, payment voiding + `v_fee_balances` + `get_dashboard_metrics` consistency, and staff role rejection on `void_payment`.
2. **Phases 4–5 (Workflows & AI Reliability):** Re-add `lib/ai/ollama.ts` and wire `lib/ai/provider.ts` so `AI_PROVIDER=ollama` works in local development, while `process.env.VERCEL` always enforces Gemini (never calling `127.0.0.1:11434` on Vercel).
3. **Phase 6 (UI/UX Polish):** Add accessible confirmation dialogs (`Modal`) before archiving/restoring students, courses, and batches, ensuring buttons disable during submission.
4. **Phases 7–8 (Testing, Docs & Final Report):** Run `typecheck`, `lint`, `test:unit`, `test:integration`, and `build`; update `README.md`, `.env.example`, and create `FINAL_QA_REPORT.md`.
