# ClassDesk — Institute Management Lite

Operations dashboard for coaching institutes and tuition centres: enquiries, admissions, courses & batches, daily attendance, manual fee recording with receipts/voids, reports, and a read-only Gemini AI assistant.

## Tech Stack

- **App:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide React, Recharts, Zod
- **Database:** Local SQLite (`better-sqlite3`, stored at `data/classdesk.db`, auto-migrated & seeded on first run)
- **Auth:** Signed HTTP-only session cookies (`scrypt` password hashing + HMAC-SHA256)
- **AI Assistant:** Google Gemini (`@google/genai`, `gemini-2.5-flash` default)

## Local Setup

### 1. Prerequisites

- Node.js 20+ and npm
- Google Gemini API key (`GEMINI_API_KEY`) for the AI assistant

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and set your Gemini API key:

```env
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash
AUTH_SECRET=local-dev-secret
```

### 3. Run the Application

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. On first run, `data/classdesk.db` is created and seeded automatically with **Summit Learning Centre** (3 courses, 4 batches, 16 fictional Indian students, 6 enquiries, attendance history, and fee obligations).

### 4. Local Demo Login Accounts

Sign in at `/login` (one-click autofill buttons are available on the login card):

- **Admin:** `admin@summit-demo.local` / `SummitDemo2026!`
- **Staff:** `staff@summit-demo.local` / `SummitStaff2026!`

### 5. Verification Commands

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run build
```
