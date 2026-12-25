# ClassDesk — Institute Management Lite

Operations dashboard for coaching institutes and tuition centres: enquiries, admissions, courses & batches, daily attendance, manual fee recording with receipts/voids, reports, and a read-only AI institute assistant.

## Tech Stack

- **App:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide React, Recharts, Zod
- **Database & Auth:** Supabase PostgreSQL + `@supabase/ssr` (RLS + composite workspace FKs + transactional RPCs)
- **AI Assistant:** Google Gemini (`@google/genai`, `gemini-2.5-flash` default)

## Local Setup

### 1. Prerequisites

- Node.js 20+ and npm
- Docker Desktop (for local Supabase)
- Google Gemini API key (`GEMINI_API_KEY`) for the AI assistant

### 2. Start Local Supabase & Apply Migrations + Seed

```powershell
npx supabase start
npx supabase test db
```

This applies all migrations in `supabase/migrations/`, seeds **Summit Learning Centre** (`supabase/seed.sql` with 16 fictional Indian students, 3 courses, 4 batches, 6 enquiries, attendance history, and fee obligations), and runs the 26 pgTAP database tests.

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your local Supabase URL, publishable key (printed by `npx supabase start`), and `GEMINI_API_KEY`:

```env
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-local-publishable-key>

GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash

# Optional: server-only auto-login for public demo deployments
DEMO_AUTO_SIGNIN_EMAIL=
DEMO_AUTO_SIGNIN_PASSWORD=
```

### Vercel Environment Variables

Set these in **Vercel Project Settings -> Environment Variables** before deploying:

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Your Supabase publishable/anon key (also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY`) |
| `GEMINI_API_KEY` | Yes (for AI) | Server-side Google Gemini API key |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-2.5-flash` |
| `DEMO_AUTO_SIGNIN_EMAIL` | Optional | Server-only email for automatic public demo sign-in; if omitted, users sign in at `/login` |
| `DEMO_AUTO_SIGNIN_PASSWORD` | Optional | Server-only password paired with `DEMO_AUTO_SIGNIN_EMAIL` |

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
