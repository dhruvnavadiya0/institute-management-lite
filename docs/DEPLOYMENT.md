# Production deployment

## Required services

1. Create a hosted Supabase project. Apply the SQL files in `supabase/migrations/` in filename order using the Supabase SQL Editor or CLI. The local `127.0.0.1:54321` project cannot serve a Vercel deployment.
2. Create an Auth user and a row in `public.workspace_members` for that user's ID and your workspace. For a fresh demo project, run `supabase/seed.sql` after migrations to create the fictional Summit Learning Centre dataset. Do not run the seed against an existing production database without reviewing its contents.
3. Set these environment variables in the Vercel project for Production and Preview as appropriate.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Hosted Supabase project URL, beginning with `https://` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Hosted project's publishable or anon key |
| `AI_PROVIDER` | `gemini` |
| `GEMINI_API_KEY` | Server-side Gemini API key |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-2.5-flash` |

The current application has no login form. For a private demonstration, `DEMO_AUTO_SIGNIN_EMAIL` and `DEMO_AUTO_SIGNIN_PASSWORD` can sign every visitor into the same Supabase account. **Do not configure these variables on a public, unprotected deployment.** Use Vercel Deployment Protection for a private demonstration, or add interactive authentication before public launch. Without either a user session or demo credentials, protected pages and APIs return authentication errors.

4. Import the GitHub repository into Vercel as a Next.js project. Keep the repository root as the root directory and use the default `npm run build` command. Redeploy after setting or changing environment variables.
5. Open the deployment and verify the dashboard, a student profile, enquiries, attendance, fees, reports, and one assistant question. Check that the Supabase user has the intended `admin` or `staff` membership. Live AI questions need a valid Gemini key and network access to the Gemini API.

Keep `.env.local` on the local machine. It is ignored by Git. The Vercel build uses only variables set in Vercel's project settings.
