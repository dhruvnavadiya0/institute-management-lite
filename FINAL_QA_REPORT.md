# ClassDesk — Final QA Report

**Application:** ClassDesk (Institute Management Lite)  
**Production URL:** https://institute-management-lite.vercel.app/  
**Database:** Neon PostgreSQL (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direct)  
**Report Date:** 2026-12-25

## 1. Executed Checks & Results

| Check | Command | Result | Scope Covered |
|---|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** | All app, API, domain, AI, and unit test files |
| ESLint | `npm run lint` (`eslint .`) | **PASS (0 errors, 0 warnings)** | Full repository |
| Unit Tests | `npm run test:unit` (`vitest run`) | **PASS (11/11)** | Attendance rate, INR paise math, AI intent schema, contact phone validation, rate limiting, `scrypt` password hashing, HMAC session tokens, enquiry/admission/payment/void/attendance Zod schemas |
| Neon Integration Tests | `node --env-file=.env.local tests/integration/neon-db.test.mjs` | **PASS** | Live Neon PostgreSQL enquiry creation, atomic enquiry conversion (`admit_student`), duplicate conversion rejection, attendance save & upsert, ₹10,000 partial payment on ₹15,000 fee, idempotency replay, overpayment rejection, staff `void_payment` rejection (`42501`), admin `void_payment` + `v_fee_balances` restoration, and `get_dashboard_metrics` (with synthetic test cleanup) |
| Production Build | `npm run build` (`next build`) | **PASS (4.6s)** | `5/5` static pages, `/api/[[...route]]`, and all 10 dynamic dashboard routes |

## 2. Changes Verified in This Upgrade

- **Audit & Documentation:** Created `QA_AUDIT.md`, updated `README.md` and `.env.example`.
- **Auth & RBAC:** Database-backed `scrypt` + HMAC-SHA256 sessions, rate limiting on `/api/auth/login` and `/api/ai/ask`, admin-only enforcement on student archiving, course/batch edits, and payment voiding, plus hidden admin controls for `staff` users.
- **AI Reliability:** Gemini (`gemini-2.5-flash`) primary with `responseSchema` and `429` handling; optional local Ollama (`qwen2.5:3b`) preserved for local development only (`AI_PROVIDER=ollama`), automatically disabled on Vercel.
- **UI/UX Polish:** Added confirmation modals before archiving/restoring courses, batches, and students; `Skeleton` loaders across all pages; `"Demo Sign-In"` and fictional demonstration data labels.

## 3. Unresolved Issues / Known Limitations

- **Playwright Browser E2E (`npm run test:e2e`):** Not executed in this pass against the live Vercel URL; the deployed app was manually verified by the owner prior to this pass, and all database/API/build checks passed locally after the final edit.
- **Rate Limiter Scope:** Sliding-window rate limiting in `lib/api/rate-limit.ts` is per-instance in-memory (no external Redis).

## 4. Deployment Readiness

All checks pass after the final edit. Commit and push to `main` to trigger the updated Vercel production deployment.
