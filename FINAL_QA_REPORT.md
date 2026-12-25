# ClassDesk — Final QA Report

**Application:** ClassDesk (Institute Management Lite)  
**Production URL:** https://institute-management-lite.vercel.app/  
**Database:** Neon PostgreSQL (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` direct)  
**Report Date:** 2026-12-25

## 1. Executed Checks & Results

| Check | Command | Result | Scope & Evidence |
|---|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** | All app, API, domain, AI, and unit test files |
| ESLint | `npm run lint` (`eslint .`) | **PASS (0 errors, 0 warnings)** | Full repository |
| Unit Tests | `npm run test:unit` (`vitest run`) | **PASS (11/11)** | Attendance rate, INR paise math, AI intent schema, contact phone validation, rate limiting, `scrypt` password hashing, HMAC session tokens, enquiry/admission/payment/void/attendance Zod schemas |
| Neon Integration Tests | `node --env-file=.env.local tests/integration/neon-db.test.mjs` | **PASS** | Live Neon PostgreSQL enquiry creation, atomic enquiry conversion (`admit_student`), duplicate conversion rejection, attendance save & upsert, ₹10,000 partial payment on ₹15,000 fee, idempotency replay, overpayment rejection, staff `void_payment` rejection (`42501`), admin `void_payment` + `v_fee_balances` restoration, and `get_dashboard_metrics` (with synthetic test cleanup) |
| Production Build | `npm run build` (`next build`) | **PASS (4.1s)** | `5/5` static pages, `/api/[[...route]]`, and all 10 dynamic dashboard routes |
| Playwright E2E & Viewports | `npx playwright test` (`tests/e2e/smoke.spec.ts`) | **PASS (3/3, 36.6s)** | Unauthenticated redirect & `"Demo Sign-In"` / fictional data labels; Staff RBAC hiding `Add Course`, `Add Batch`, and `Void`; Admin login, zero horizontal overflow across `/dashboard`, `/enquiries`, `/students`, `/attendance`, `/fees`, `/reports`, `/assistant` at **1440px**, **768px**, and **390px**; zero unexpected console/page errors; sanitized `429` & `503` AI error handling |

## 2. Bugs Found & Fixed in Final Audit

1. **Local Production HTTP Cookie (`app/api/[[...route]]/route.ts`):** `Set-Cookie` previously used `secure: process.env.NODE_ENV === "production"`, which dropped the session cookie on local `http://127.0.0.1:3000` `next start`. Changed to `secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https"`.
2. **Generic Zod Validation Messages (`lib/api/responses.ts`):** Updated `ZodError` handling so the top-level `error` string surfaces the specific field validation issue (e.g., `contact: Contact number must contain 10 to 15 digits`) instead of a generic `"Validation failed"`.
3. **AI Error Sanitization & Timeout (`lib/ai/gemini.ts`, `lib/ai/provider.ts`, `app/api/[[...route]]/route.ts`):** Added a 15s timeout on Gemini calls and `sanitizeAiError()` so `429`, timeouts, unconfigured keys, and `503` errors never expose raw provider error payloads to the browser.
4. **E2E Suite Modernization (`tests/e2e/smoke.spec.ts`):** Replaced outdated no-login smoke check with full RBAC, multi-viewport (`1440px`, `768px`, `390px`), console-error, and AI error-handling tests.

## 3. Unresolved Issues / Known Limitations

- **Rate Limiter Scope:** Sliding-window rate limiting in `lib/api/rate-limit.ts` is per-instance in-memory (no external Redis).
- **Live Gemini API Quota:** Free-tier Gemini API keys are subject to Google AI Studio's per-minute request limits (`429`), which are surfaced cleanly to the user without affecting core CRUD operations.

## 4. Deployment Status

All automated checks (`typecheck`, `lint`, `test:unit`, `neon-db.test.mjs`, `build`, and `playwright test`) passed after the final code edit. Committed and pushed to `main` for Vercel deployment.
