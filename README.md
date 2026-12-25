# ClassDesk — Institute Management Lite

Operations dashboard for coaching institutes and tuition centres: enquiries, admissions, courses & batches, daily attendance, manual fee recording with receipts/voids, reports, and a read-only AI institute assistant.

## Overview & Features

- **Enquiries & Admissions:** Track prospective enquiries (`new`, `contacted`, `interested`, `converted`, `lost`), convert enquiries atomically into students + enrollments + fee obligations, or admit students directly.
- **Courses & Batches:** Admin-managed course catalog, batch schedules, fee templates, and archive/restore controls.
- **Attendance:** Daily batch roster marking (`present`, `absent`, `late`, `leave`) in `Asia/Kolkata`, bulk Mark All Present, atomic upsert, separate unmarked count, and attendance rate `(present + late) / (present + absent + late)`.
- **Fees, Receipts & Voids:** Integer-paise fee obligations (`v_fee_balances`), partial/full manual payment recording with idempotency keys, overpayment rejection, printable receipts, and admin-only audited payment voiding.
- **Overview & Reports:** Real-time institute metrics (`get_dashboard_metrics`), date/batch filters, and Recharts visualizations.
- **Read-Only AI Assistant:** Natural-language queries classified via Gemini (`gemini-2.5-flash`) or optional local Ollama (`qwen2.5:3b`) into allowlisted parameterized PostgreSQL queries.

## System Architecture

- **Frontend & API:** Next.js 15 App Router, TypeScript, Tailwind CSS, Recharts, Zod, and unified API handler (`app/api/[[...route]]/route.ts`).
- **Database:** Neon PostgreSQL (`pg` pooled `DATABASE_URL` for runtime, direct `DATABASE_URL_UNPOOLED` for migrations).
- **Authentication & RBAC:** Database-backed users (`public.users` + `public.workspace_members`), `scrypt` password hashing, HMAC-SHA256 signed HTTP-only cookies (`classdesk_session`), and role checks (`admin` vs `staff`).

## Database Design

Versioned migrations in `db/migrations/`:
- `001_init_schema.sql`: `users`, `workspaces`, `workspace_members`, `courses`, `batches`, `students`, `enquiries`, `enrollments`, `attendance`, `fee_obligations`, `payments`, `audit_events`, composite `(workspace_id, id)` foreign keys, `CHECK` constraints, indexes, and `v_fee_balances`.
- `002_functions.sql`: transactional PL/pgSQL functions `admit_student`, `save_attendance`, `record_payment`, `void_payment`, and `get_dashboard_metrics`.

## Local Setup

1. Create a free PostgreSQL project at [neon.tech](https://neon.tech).
2. Copy `.env.example` to `.env.local` and fill in your credentials:

```env
DATABASE_URL=postgresql://user:password@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://user:password@ep-example.region.aws.neon.tech/neondb?sslmode=require
AUTH_SECRET=replace-with-a-random-32-char-secret
AI_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
```

3. Install dependencies, run migrations, and seed fictional demonstration data:

```powershell
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

## Demo Login Instructions

Open `http://localhost:3000/login` (all seeded records for **Summit Learning Centre** are fictional demonstration data):

- **Admin:** `admin@summit-demo.local` / `SummitDemo2026!` (full access including courses, batches, student archiving, and payment voiding)
- **Staff:** `staff@summit-demo.local` / `SummitStaff2026!` (enquiries, admissions, attendance, and payment recording)

## Gemini & Local Ollama Configuration

- **Production / Vercel:** Uses Google Gemini (`AI_PROVIDER=gemini`, `GEMINI_API_KEY`). Localhost Ollama is automatically ignored when `VERCEL` or `VERCEL_ENV` is present.
- **Local Development (Optional Ollama):** Set `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://127.0.0.1:11434`, and `OLLAMA_MODEL=qwen2.5:3b` in `.env.local`.

## Vercel Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the full Vercel environment variable checklist (`DATABASE_URL`, `AUTH_SECRET`, `GEMINI_API_KEY`).

## Security Considerations

- All secrets (`DATABASE_URL`, `AUTH_SECRET`, `GEMINI_API_KEY`) remain server-side only.
- Sliding-window rate limiting protects `POST /api/auth/login` and `POST /api/ai/ask`.
- AI assistant never executes arbitrary SQL or mutates records.

## Known Limitations

- Rate limiting is in-memory per serverless instance (sufficient for demo/MVP scale).
- `DEMO_AUTO_SIGNIN_EMAIL` is optional and omitted by default so `/login` is enforced.

## Verification

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run build
node --env-file=.env.local tests/integration/neon-db.test.mjs
```
