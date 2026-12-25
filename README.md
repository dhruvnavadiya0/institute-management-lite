# ClassDesk — Institute Management Lite

Operations dashboard for coaching institutes and tuition centres: enquiries, admissions, courses & batches, daily attendance, manual fee recording with receipts/voids, reports, and a read-only Gemini AI assistant.

## Tech Stack

- **App:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide React, Recharts, Zod
- **Storage:** Zero-native-dependency transactional JSON store (`data/classdesk.json` locally, `/tmp/classdesk.json` on Vercel) with a unified single-lambda API router (`/api/[[...route]]`)
- **Auth:** Signed HTTP-only session cookies (`scrypt` password hashing + HMAC-SHA256)
- **AI Assistant:** Google Gemini (`@google/genai`, `gemini-2.5-flash` default)

## Local Setup

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. Sign in at `/login` with the seeded **Summit Learning Centre** accounts (one-click autofill buttons are on the login card):

- **Admin:** `admin@summit-demo.local` / `SummitDemo2026!`
- **Staff:** `staff@summit-demo.local` / `SummitStaff2026!`

## Vercel Environment Variables

| Variable | Required | Notes |
|---|---|---|
| `GEMINI_API_KEY` | Yes (for AI) | Server-side Google Gemini API key |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-2.5-flash` |
| `AUTH_SECRET` | Recommended | Random secret for signing session cookies |
| `DEMO_AUTO_SIGNIN_EMAIL` | Optional | Set `admin@summit-demo.local` to skip `/login` for public demos |

## Verification

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run build
```
