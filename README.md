# ClassDesk — Institute Management Lite

Operations dashboard for coaching institutes and tuition centres: enquiries, admissions, courses & batches, daily attendance, manual fee recording with receipts/voids, reports, and a read-only Gemini AI assistant.

## Tech Stack

- **App:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide React, Recharts, Zod
- **Database:** Neon PostgreSQL (`pg` pooled connections for runtime, direct unpooled connection for migrations)
- **Auth:** Database-backed users (`public.users` + `public.workspace_members`), `scrypt` password hashing, and HMAC-SHA256 signed HTTP-only session cookies
- **AI Assistant:** Google Gemini (`@google/genai`, `gemini-2.5-flash` default)

## Local Setup with Neon PostgreSQL

### 1. Create a Free Neon Project

1. Sign in at [neon.tech](https://neon.tech) and create a free PostgreSQL project.
2. Copy both connection strings from the Neon dashboard:
   - **Pooled connection string** (`-pooler` host) → `DATABASE_URL`
   - **Direct (unpooled) connection string** → `DATABASE_URL_UNPOOLED`

### 2. Configure `.env.local`

Copy `.env.example` to `.env.local` and fill in your values:

```env
DATABASE_URL=postgresql://...@ep-...-pooler...aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://...@ep-......aws.neon.tech/neondb?sslmode=require
AUTH_SECRET=replace-with-a-random-32-char-secret
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
```

### 3. Run Migrations & Idempotent Seed

```powershell
npm install
npm run db:migrate
npm run db:seed
```

- `npm run db:migrate` applies `db/migrations/*.sql` idempotently using `DATABASE_URL_UNPOOLED`.
- `npm run db:seed` safely inserts **Summit Learning Centre** (3 courses, 4 batches, 16 fictional Indian students, 6 enquiries, attendance history, fees, and payments) using `ON CONFLICT DO NOTHING` without overwriting existing records.

### 4. Run Locally

```powershell
npm run dev
```

Open `http://localhost:3000` and sign in at `/login`:

- **Admin:** `admin@summit-demo.local` / `SummitDemo2026!`
- **Staff:** `staff@summit-demo.local` / `SummitStaff2026!`

## Verification Commands

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run build
node --env-file=.env.local tests/integration/neon-db.test.mjs
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Vercel deployment instructions.
