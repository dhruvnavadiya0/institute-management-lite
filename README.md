# ClassDesk — Institute Management Lite

Operations dashboard for coaching institutes and tuition centres: enquiries, admissions, courses & batches, daily attendance, manual fee recording with receipts/voids, reports, and a read-only AI institute assistant.

## Tech Stack

- **App:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide React, Recharts, Zod
- **Database & Auth:** Supabase PostgreSQL + `@supabase/ssr` (RLS + composite workspace FKs + transactional RPCs)
- **AI Assistant:** Local Ollama (`qwen2.5:3b` default) and optional Gemini (`@google/genai`)

## Local Setup

### 1. Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for local Supabase)
- Ollama with `qwen2.5:3b` (`ollama pull qwen2.5:3b`) for local AI

### 2. Start Local Supabase & Apply Migrations + Seed

```powershell
npx supabase start
npx supabase test db
```

This applies all migrations in `supabase/migrations/`, seeds **Summit Learning Centre** (`supabase/seed.sql` with 16 fictional Indian students, 3 courses, 4 batches, 6 enquiries, attendance history, and fee obligations), and runs the 26 pgTAP database tests.

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your local Supabase URL & publishable key (printed by `npx supabase start`):

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-local-publishable-key>

AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:3b

GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
```

To use Gemini instead of local Ollama (e.g. on Vercel), set `AI_PROVIDER=gemini` and provide `GEMINI_API_KEY` in `.env.local` or Vercel environment variables.

## Deploying to Vercel

The local Supabase and Ollama addresses in `.env.local` are reachable only from this computer. A Vercel deployment requires a hosted Supabase project and a hosted AI provider. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the exact environment variables, database migration steps, and authentication requirements. Never commit `.env.local` or add a Supabase service role key to a `NEXT_PUBLIC_` variable.

### 4. Provision a Demo Login Account

No hardcoded passwords are stored in the repository. Create a user in Supabase Auth (Studio at `http://127.0.0.1:54323` or `supabase.auth.admin.createUser`) and assign them to **Summit Learning Centre** (`11111111-1111-4111-8111-111111111111`) as `admin` or `staff`:

```sql
INSERT INTO public.workspace_members (workspace_id, user_id, role)
VALUES ('11111111-1111-4111-8111-111111111111', '<USER_UUID>', 'admin')
ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role;
```

### 5. Run the Application & Tests

```powershell
npm install
npm run dev
```

Verification commands:

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run build
npx supabase test db
```
