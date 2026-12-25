# Deployment Guide — Neon PostgreSQL + Vercel

## 1. Prepare Neon Database

1. Create a free Neon project at [neon.tech](https://neon.tech).
2. Run migrations and seed once from your local machine against the Neon database:

```powershell
npm run db:migrate
npm run db:seed
```

## 2. Configure Vercel Environment Variables

In **Vercel Project Settings -> Environment Variables** (Production & Preview), add:

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Neon **pooled** connection string (`-pooler` hostname, `sslmode=require`) |
| `DATABASE_URL_UNPOOLED` | Optional | Neon **direct** connection string (used if running `db:migrate` from CI) |
| `AUTH_SECRET` | Yes | Strong random secret (32+ characters) for HMAC-SHA256 session cookies |
| `GEMINI_API_KEY` | Yes (for AI) | Google Gemini API key |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-2.5-flash` |
| `DEMO_AUTO_SIGNIN_EMAIL` | Optional | Leave blank to require `/login`; set to `admin@summit-demo.local` only for passwordless public demo mode |

> Never prefix `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `AUTH_SECRET`, or `GEMINI_API_KEY` with `NEXT_PUBLIC_`.

## 3. Deploy & Verify Persistence

1. Push to `main` (or trigger a Vercel deployment after approval).
2. Sign in at `/login`.
3. Verify persistence across page refresh and redeployment:
   - Admit a fictional student or convert an enquiry.
   - Mark attendance on `/attendance` and reload.
   - Record a partial fee payment on `/fees`, confirm updated outstanding balance, and reload.
