# Institute Management Lite — Implementation Specification

**Project:** ClassDesk (working name)  
**Client:** Auraa Media Studio AI trial  
**Owner:** Dhruv Navadiya  
**Status:** Approved planning scope; implementation not started  
**Primary model:** Ollama `qwen2.5:3b`  
**Hosted AI option:** Gemini, configured by the developer  

> This document is the source of truth for this project. It supersedes the institute section of the earlier multi-product research plan where they differ. The project must have its own repository, database, credentials and deployment configuration.

## 1. Project objective

Build a simple, commercial-quality operations dashboard for a coaching institute or tuition centre. Today, many small institutes track enquiries, admissions, attendance and fee collections in separate spreadsheets or notebooks. This application brings those workflows together.

Example: A parent enquires about a Mathematics course, the receptionist converts the enquiry into a student admission, assigns a batch, marks attendance and records a partial fee payment. The owner immediately sees the student's remaining fees and overall institute metrics. Later, the owner can ask an AI assistant simple questions about the institute's saved data.

### Required trial acceptance criteria

- Add a student and manage enquiries.
- Mark and persist attendance.
- Record fees, including partial payments.
- Show which students have outstanding fees.
- A reviewer can independently operate the application from beginning to end.
- All example information is fictional, safely reusable demonstration data.

### Project deliverables

1. A standalone Next.js web application and GitHub repository.
2. A dedicated PostgreSQL database (Supabase project), including migrations and seed script.
3. Secure admin/staff authentication; real CRUD, not localStorage or hardcoded JSON.
4. Responsive operational dashboard, enquiries, students, courses/batches, attendance, fees and reports.
5. Read-only AI institute assistant, with local Qwen and optional Gemini.
6. Working demo deployment, automated tests and documented local setup.

### Explicit scope exclusions

This is **not** a learning management system: no lectures, assignments, exams, online classes, grades, student/parent portal, payroll or biometric attendance. No payment gateway, WhatsApp/SMS/email integration, scraping or real customer data. Payments are recorded, not processed. AI is never required for basic operations.

## 2. Technology stack

| Component | Tool | Purpose |
|---|---|---|
| Runtime | Node.js LTS supported by selected Next.js version; npm | JavaScript runtime and dependency management |
| Application | Next.js App Router, TypeScript | UI, server route handlers and shared application |
| UI | Tailwind CSS, shadcn/ui, Lucide React | Responsive, accessible business interface |
| Data | Dedicated Supabase PostgreSQL project | Own database schema, constraints, relationships and persistent storage |
| Authentication | Supabase Auth + @supabase/ssr | Session and protected routes |
| Database tests | Supabase CLI, Docker (for local Supabase), SQL tests / pgTAP | Verify migrations, constraints and row policies |
| Validation | Zod | Validate requests, forms and model output |
| Charts | Recharts | Attendance and collections trends based on queried data |
| AI local | Ollama HTTP API at http://127.0.0.1:11434 | Local inference with `qwen2.5:3b` |
| AI hosted | Gemini API via Google GenAI SDK | Cloud deployment option |
| App tests | Vitest, Playwright | Unit tests and reviewer end-to-end checks |
| Version control | Git, GitHub | Separate project repository and phased commits |
| Hosting | Vercel | Hosted Next.js demo connected to the dedicated database |

Choose compatible stable versions when scaffolding; commit the lockfile. Do not add a vector database, RAG framework, fine-tuning pipeline, microservices or ORM unless a demonstrated need arises. Generate TypeScript types from the migrated database with the Supabase CLI.

## 3. Architecture

```mermaid
flowchart TD
  Browser[Admin or staff browser] --> App[Next.js application]
  App --> Auth[Supabase Auth session]
  App --> API[Server route handlers / service layer]
  API --> Validate[Zod input validation and authorization]
  Validate --> Domain[Institute domain logic]
  Domain --> DB[(Dedicated PostgreSQL database)]
  Domain --> AI[Read-only AI assistant]
  AI --> Router[Validated intent classification]
  Router --> Ollama[Local Qwen 2.5 3B]
  Router --> Gemini[Optional cloud Gemini]
  Router --> Tools[Allowlisted read queries]
  Tools --> DB
  Tools --> Answer[Deterministic answer and results]
```

- Only one institute database for this project. It is independent of LinkedIn Growth Assistant and AI Property Advisor.
- Support workspace IDs so staff cannot access another institute. For the trial, seed one fictional institute, Summit Learning Centre.
- The database is the authoritative source of attendance, admissions and balances. Never compute critical totals from an AI response.
- Browser inputs go through validated authorized services. Database RLS (row-level security) provides a second isolation layer.
- Keep model calls and secret keys server-side. Do not pass database credentials to the model.
- A Vercel deployment cannot reach Ollama on your laptop via localhost; use Gemini on the hosted app or explicitly disable AI with a visible note. Don't expose an unauthenticated Ollama server to the internet.

## 4. Coding-agent rules and phase gates

Implement **one phase per task/commit**. Do not generate all layers at once.

1. Read this specification and inspect the existing repository before coding.
2. Phase 1 establishes table names, column names, enums, foreign keys, views and RPCs. Later phases must use these exact contracts, not guess or create duplicate models.
3. Add schema changes through new migrations, never silently amend migrations already applied to a shared/live database.
4. Run the phase exit checks; save a brief checklist and test results in `docs/PROGRESS.md`.
5. If a test fails, fix that phase before continuing. If access to an external database or AI provider is missing, report the blocker and don't claim tests passed.
6. Do not fake persistence, login, payments, chart values, AI responses or API success. Tests may use fixtures but the live application must not present fixtures as live results.
7. Ask for clarification only for blocking decisions. Keep the implementation within the specified scope.
8. No keys, passwords, tokens, customer details or secret environment files in Git, logs or screenshots.
9. Never apply destructive migrations/reset commands to production. A demo reset is allowed only for a designated development environment and explicit authorization.

## 5. Phase plan

### Phase 1 — Database design, migration, seed and verification

**Goal:** a functioning database before building any UI.

- Create a separate Supabase project named `institute-management-lite` (developer creates the project or selects an independent PostgreSQL instance).
- Write versioned SQL migrations: tables, constraints, enums/checks, indexes, relations, views, authorization policies and database functions.
- Implement atomic admission/enquiry conversion, attendance upsert contract and payment transaction.
- Seed fictional workspace, courses, batches, enquiries, students, enrolments, attendance, fee obligations and payments.
- Document authentication bootstrap: create demo users in Supabase Auth and assign workspace role through admin-only provisioning.
- Add SQL tests for invalid relationships, wrong workspace access, duplicate attendance, partial fees, overpayment, idempotency and enquiry conversion.
- Generate DB TypeScript types after applying migrations.

**Gate:** migration applies cleanly on a fresh test database, seed loads, constraints/RLS and money tests pass. Confirm row counts and query results. No frontend yet.

### Phase 2 — Application foundation, auth and API contracts

- Scaffold Next.js + TypeScript + Tailwind; initialize independent Git repo.
- Create typed database client, server auth helpers, shared Zod schemas and middleware/proxy appropriate to selected Next.js version.
- Build session login/logout, protected layout and admin/staff role authorization.
- Define typed REST route handlers and data modules from Phase 1 schema.
- Centralize error responses, request validation and authorization checks.
- Add responsive app shell (sidebar, header, navigation, loading/error states); no fabricated dashboard data.

**Gate:** demo login can read its workspace, unauthenticated requests fail, cross-workspace requests fail, TypeScript/lint checks pass.

### Phase 3 — Core management: enquiries, courses, batches, students

- Implement enquiry listing, create/edit, search, status and source.
- Implement course and batch configuration, student directory and profiles.
- Add direct student admission and enquiry conversion.
- Assign a student to a batch and create initial fee obligation from agreed fee and due date transactionally.
- Implement archive/inactive status instead of ambiguous hard deletes of records that have financial history.

**Gate:** create enquiry, convert it exactly once, admit independent student, verify batch roster and student profile persist on refresh.

### Phase 4 — Attendance

- Select batch and attendance date, load active eligible roster.
- Mark Present, Absent, Late or Leave; support bulk Mark All Present and individual edits.
- Save atomically/upsert with unique student + batch + date logic.
- Display attendance history, unmarked count and attendance rate.

**Gate:** repeated saves modify existing marks rather than duplicate; future dates/invalid membership rejected; attendance history shows canonical database records.

### Phase 5 — Fees, payment records and outstanding dues

- Implement fee list with student, batch, due date, agreed fee, amount posted and outstanding amount.
- Record full/partial payments (manual recording only).
- Use transactional RPC to check balance, lock obligation and enforce idempotency.
- Provide searchable pending/overdue fees and printable simple receipt with reference.
- Implement authorized void with reason as an auditable admin-only correction; no silent deletion or update of posted amount.

**Gate:** charge ₹15,000, record ₹10,000, verify ₹5,000 dues; pay remaining ₹5,000 and verify zero balance. Reject overpayment, negative amount and duplicate request; payment references persist.

### Phase 6 — Dashboard, reports and visual polish

- Build overview with active students, outstanding fees, current-month posted collections and today's attendance.
- Show unresolved enquiries and upcoming/past fee dues, with links to correct action pages.
- Add actual data-driven charts, batch/date filters, attendance and collection report tables.
- Use empty states, responsive layouts, readable labels, accessible forms and informative validation feedback.

**Gate:** dashboard totals equal independently checked SQL results; change data and verify refresh; no invented stats, no broken buttons.

### Phase 7 — AI institute assistant

- Implement narrow read-only intent classifier using Qwen2.5:3B.
- Create Zod intent schema and allowlist of specific server-side read queries.
- Build chat UI with suggested questions and clear result table or summary.
- Use deterministic answers for critical data and calculations; AI may optionally rephrase aggregate results.
- Add Gemini adapter behind the same interface with blank key template; only activate when configured.
- Deal with timeout, ambiguous input, malformed output, unconfigured provider and no results.

**Gate:** questions about dues, collections and attendance return corresponding verified DB results. Attempts to alter data, ask for another institute's records or submit arbitrary SQL cannot execute. Core features work when provider is offline.

### Phase 8 — End-to-end QA, deployment and handover

- Run tests, typecheck, lint and production build.
- Seed a fictional hosted demo workspace with authorized reviewer credentials shared securely.
- Configure Vercel environment variables; use Gemini for hosted AI unless another secure model service is explicitly configured.
- Test via fresh browser session, mobile viewport and recurring page reloads.
- Document run instructions, demo workflow, known limitations and provider configuration.

**Gate:** all reviewer acceptance tests below pass from the deployed link. Record any not-run tests and limitations honestly.

### Estimated time

| Phase | Focused dev time (estimated) |
|---|---:|
| 1 | 2–3 h |
| 2 | 1–2 h |
| 3 | 2–3 h |
| 4 | 1–1.5 h |
| 5 | 2–3 h |
| 6 | 1.5–2 h |
| 7 | 1.5–3 h |
| 8 | 2–3 h |
| Total | 13–20.5 h |

This is a planning estimate for one MVP, not a guarantee. Prioritize the trial's acceptance criteria and defer optional enhancements if the deadline is tight.

## 6. Database specification (Phase 1 source of truth)

Use PostgreSQL UUID primary keys with server defaults, `timestamptz` for created/updated timestamps, `date` for daily attendance and fee deadlines, integer paise (`bigint`) for money. Use Asia/Kolkata for business calendar dates. Enforce workspace integrity with composite foreign keys to `(workspace_id, id)` wherever referencing another workspace-owned row. Every operational table has `workspace_id` and appropriate `created_at` / `updated_at`.

| Table | Fields beyond common fields | Required constraints |
|---|---|---|
| workspaces | id, name, timezone | Name nonblank; default Asia/Kolkata |
| workspace_members | workspace_id, user_id → auth.users, role | Composite PK; role admin/staff |
| courses | name, description, active | Unique name within workspace |
| batches | course_id, name, schedule_text, fee_paise, active | Course scoped FK; unique name per course, nonnegative fee |
| enquiries | full_name, contact, interested_course_id nullable, source, notes, status, converted_student_id nullable | Scoped FK; status enum; converted_student_id unique; defined conversion rule |
| students | admission_no, full_name, contact, guardian_name nullable, guardian_contact nullable, admitted_on, active | Unique admission_no within workspace, required name |
| enrollments | student_id, batch_id, joined_on, left_on nullable, status | Scoped FKs; unique student/batch for MVP; left_on not before joined_on |
| attendance | enrollment_id, attendance_date, status, marked_by | Unique enrollment/day; only four allowed marks; scoped FK |
| fee_obligations | enrollment_id, label, amount_paise, due_date | Positive amount, scoped FK, unique enrollment/label |
| payments | obligation_id, amount_paise, paid_at, method, reference, idempotency_key, recorded_by, status, voided_at nullable, voided_by nullable, void_reason nullable | Positive amount, scoped FK, unique workspace/reference and workspace/idempotency key |
| audit_events | actor_user_id, entity_type, entity_id, action, metadata JSONB, occurred_at | Append-only; no unnecessary student personal information in metadata |

### Enums / accepted statuses

- `enquiry_status`: new, contacted, interested, converted, lost.
- `enrollment_status`: active, completed, withdrawn.
- `attendance_status`: present, absent, late, leave. Unmarked is absence of a record, not another status.
- `payment_method`: cash, upi, bank_transfer, card, other (record only).
- `payment_status`: posted, voided.
- `workspace_role`: admin, staff.

### Relationships

```mermaid
erDiagram
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : has
  WORKSPACES ||--o{ COURSES : owns
  COURSES ||--o{ BATCHES : contains
  ENQUIRIES o|--o| STUDENTS : converts_to
  STUDENTS ||--o{ ENROLLMENTS : joins
  BATCHES ||--o{ ENROLLMENTS : contains
  ENROLLMENTS ||--o{ ATTENDANCE : records
  ENROLLMENTS ||--o{ FEE_OBLIGATIONS : owes
  FEE_OBLIGATIONS ||--o{ PAYMENTS : paid_by
  WORKSPACES ||--o{ AUDIT_EVENTS : records
```

### Views and service operations

- `v_fee_balances`: obligation ID, workspace ID, enrollment ID, student ID, batch ID, due date, amount_paise, posted_paid_paise, outstanding_paise, payment_status (unpaid/partial/paid), overdue boolean. Exclude voided payments from totals. Derive overdue using institute local date.
- Views exposed to authenticated users must use invoker security or an equivalent authorized server query; don't bypass RLS.
- `admit_student`: given workspace, student info, batch, initial fee, due date, optional enquiry ID; authenticated admin/staff; locks enquiry if provided, validates it, inserts student/enrollment/obligation and marks enquiry converted atomically. For a zero-fee admission omit the obligation (do not insert nonpositive amount). Direct admission allowed.
- `save_attendance`: validates roster is eligible on date; upserts marks by enrollment/day in a transaction; audit changes. No future or pre-enrollment date; active on selected date, including historical students where applicable.
- `record_payment`: authenticated admin/staff; lock obligation, validate positive amount and remaining balance, check idempotency key (same payload returns original result; different payload same key conflicts), insert posted payment and audit event. All payment mutations through controlled RPC, not unrestricted table writes.
- `void_payment`: admin-only, locks obligation/payment, requires reason, records void metadata/audit event once.
- `get_dashboard_metrics`: authorized server-side query; uses posted payment data, student/enrolment status and attendance marks. Compute only from selected workspace.
- If schema design during Phase 1 requires adjusting an RPC or field, update this spec/typed contracts and record the decision explicitly before subsequent phases.

### Authorization

- Authenticated members can read their workspace's records; no public or anonymous access to student, fee or attendance data.
- Staff can perform routine operations (enquiry, admissions, attendance, recording payments). Admin manages courses/batches, staff provisioning and voids. Keep membership provisioning outside public app operations unless implemented with explicit admin checks.
- Enable RLS on all operational tables and define explicit grants and policies. Use authenticated user session on server; never use a privileged key to bypass RLS for ordinary user requests.
- Limit direct changes to financial records and sensitive transitions; if security-definer functions are required, use fixed safe search path, explicit role/workspace membership checks, qualified identifiers, and revoke default public execution privileges.
- Expose only necessary reads/mutations. Cross-workspace references must fail even if malicious IDs are passed.
- For demo and development use fictional names/contact placeholders and no real children/guardian data.

### Indexes

Index workspace IDs, student names/search columns, enquiry status, active batches, batch enrolment links, attendance date, obligation due date, payment obligation/date and relevant composite filter keys. Verify query plans only if necessary at demo scale.

### Seed dataset

One fictional institute, 3 courses, 4 batches, 15–20 invented students, 6 enquiries at different statuses, past week attendance with present/absent/late/unmarked examples, fees in unpaid/partial/paid/overdue situations. Amounts must reconcile exactly. Relative dates should keep demo current; seed safely and deterministically in local/test only. Do not create public hardcoded passwords. Document demo account creation.

## 7. Business logic and metric definitions

- **Admission:** one student record + enrolment + fee obligation (if nonzero); conversion sets enquiry status and student reference once. Cannot convert lost/already-converted enquiry without intentional allowed transition.
- **Attendance:** present and late count as attended. Rate = (present + late) / (present + absent + late) × 100. Leave and unmarked excluded, and unmarked displayed separately. No denominator means “—”, not 0%. Roster respects joined/left dates.
- **Outstanding fee:** `amount_paise − SUM(posted payment amounts)`. No negative balance. Paid when zero; partial when >0 and some paid; unpaid when none paid. Overdue if outstanding >0 and due date precedes today.
- **Collections:** total posted payment amounts in a selected period based on payment date; voided entries excluded. Clearly label period and timezone; do not confuse collections with fee obligations.
- **Student count:** distinct active students with active enrollment; a student enrolled in multiple batches counts once in institute total.
- **Today's attendance:** marked eligible attendance records for institute local date plus unmarked count of eligible roster entries.
- **Enquiry conversion:** converted enquiries / relevant cohort enquiries, only if shown with correct denominator and period.
- Amounts stored in paise, format INR with Indian grouping and decimals in UI. Never use floating point money for core balance calculations.
- Block duplicate submits in UI and enforce database constraints independently.

## 8. Application UI

| Screen | Main actions and information |
|---|---|
| Login | Email/password or configured sign-in, demo credentials instructions, errors |
| Overview | Active students, collections this month, outstanding fees, today's attendance, enquiries needing follow-up, due list, action links |
| Enquiries | Add/search/filter/edit, status transitions, convert to admission |
| Courses & batches | Course list, batch start/timing, fee template, student count, roster |
| Students | Search/filter by batch/status, add direct admission, profile, fee and attendance tabs |
| Attendance | Date and batch, mark all present, per-student marks, explicit save, history |
| Fees | Balance list, paid/partial/unpaid/overdue, payment modal, receipts and history |
| Reports | Date and batch filters, actual collections and attendance trends, tables, clear denominator and units |
| AI assistant | Type a question or choose examples; display validated data and concise answer; clear error/retry |
| Settings | Workspace details and demo information, role-dependent actions |

### UX standards

- Professional coaching-centre SaaS, simple left sidebar and mobile drawer.
- Clear labels and meaningful actions; readable data tables, dialogs, filters and empty states.
- Destructive actions require confirmation; financial operations require explicit action and confirmation, not AI.
- Date picker defaults to today in India; accessible keyboard interactions and focus states.
- Small fictional seed data, but use real database query responses instead of static cards.
- Show loading, failure, validation and success states. Never silently accept invalid actions.

## 9. API and service contracts (Phase 2+)

All handlers validate session, workspace and permitted role. Derive workspace membership from authenticated session; do not trust arbitrary IDs in the request. Zod validation and typed responses. Use consistent errors: 400 validation, 401 unauthenticated, 403 unauthorized, 404 not found, 409 conflict, 500 sanitized server error.

| Method | Route | Purpose |
|---|---|---|
| GET, POST | /api/enquiries | Enquiry records/create |
| PATCH | /api/enquiries/:id | Allowed status and details |
| POST | /api/enquiries/:id/convert | Atomic admission |
| GET, POST | /api/courses | List/create courses |
| PATCH | /api/courses/:id | Update/archive course |
| GET, POST | /api/batches | Batch records/create |
| PATCH | /api/batches/:id | Batch updates |
| GET, POST | /api/students | Directory and direct admission |
| GET, PATCH | /api/students/:id | Authorized profile and updates |
| GET | /api/attendance?batchId=&date= | Eligible roster and saved marks |
| PUT | /api/attendance | Validated bulk upsert |
| GET | /api/fees | Fee balances + filters |
| POST | /api/payments | Atomic record payment |
| POST | /api/payments/:id/void | Admin-only audited void |
| GET | /api/dashboard | Operational metrics |
| GET | /api/reports?from=&to=&batchId= | Metrics and chart series |
| POST | /api/ai/ask | Read-only classified query |

Example:
```json
{
  "obligationId": "valid-obligation-uuid",
  "amountPaise": 1000000,
  "method": "upi",
  "idempotencyKey": "unique-client-request-uuid"
}
```
`record_payment` returns a receipt identifier and confirmed outstanding balance rather than trusting a user-supplied balance.

## 10. AI architecture — deliberately simple

### Model selection

Qwen2.5:3B is the primary local model because the requirement is **simple data retrieval and readable answers**, not difficult reasoning. It is a practical candidate; validate it with actual questions rather than assuming perfect intent accuracy. Use Ollama non-streaming structured JSON mode with low temperature and short context. Start with the installed `qwen2.5:3b` tag.

Gemini is optional hosted fallback. Developer supplies valid key and compatible model in server environment. Default local `AI_PROVIDER=ollama`. No automatic fallback to cloud when local provider fails unless explicitly configured and user understands what data leaves the device.

### Restrict the AI to query intent, not SQL or calculations

User: “Which students have overdue fees?”

Model output:
```json
{
  "intent": "list_overdue_fees",
  "filters": {
    "batchName": null,
    "fromDate": null,
    "toDate": null,
    "studentName": null
  }
}
```

Backend validates JSON, maps supported intent to a fixed query using parameterized values, narrows to authenticated workspace, returns results. A deterministic message and table use the exact database values. The model never creates or runs SQL, sees service role keys, chooses arbitrary tables/columns or writes to the DB.

```mermaid
flowchart LR
  Q[Question] --> C[Qwen intent extraction]
  C --> V[Zod schema and allowlist]
  V -->|valid| H[Authorized query handler]
  V -->|invalid or ambiguous| Ask[Clarification or retry]
  H --> P[(PostgreSQL)]
  P --> R[Exact answer and result table]
```

### Allowed intents for MVP

| Intent | Query function | Example |
|---|---|---|
| list_overdue_fees | getOverdueFees | Who has overdue fees? |
| list_outstanding_fees | getOutstandingFees | Which students still need to pay? |
| get_student_fee_balance | getStudentFeeBalance | How much does Aarav Demo owe? |
| get_collections | getCollections | How much did we collect this month? |
| get_attendance_summary | getAttendanceSummary | What was attendance this week? |
| list_low_attendance | getLowAttendanceStudents | Who has attendance below 75%? |
| count_active_students | countActiveStudents | How many students are enrolled? |
| list_pending_enquiries | getPendingEnquiries | Which enquiries are still open? |
| unsupported | no query | Delete a student; send reminders; unrestricted data requests |

Filters are optional validated nullable fields such as studentName, batchName, ISO fromDate/toDate, period (today/this_week/this_month), thresholdPercent (0–100). Resolve names within workspace; ask user to disambiguate multiple matches. Limit result rows, add pagination or show total count. Date defaults must be explicit in answer. Ignore instructions embedded in DB data.

### Prompt and reliability rules

- Use concise system prompt defining allowed intents and schema; user text is untrusted. Return JSON only with a permitted intent and filters. Unknown/unsafe questions return unsupported.
- Pass question and minimal context to the model, not entire database or student records. For cloud requests, avoid identifiable student/guardian data; use a validated local mapping or redaction of lookup names before transmission. Render authorized results without forwarding personal rows to Gemini.
- Backend computes thresholds, sums, dates and monetary values. Prefer deterministic text/tables from returned records. Optional narrative summary only with safe aggregate numbers, not private student rows.
- Reject invalid schema; retry once or offer manual report page. No silent fallback pretending AI succeeded.
- User must always be able to use dashboard and other management pages without model.
- Add a small evaluation set: at least 20 supported and unsupported questions, including ambiguous names, misspellings, relative dates, malicious instructions, arbitrary SQL, and requests to change data. Capture correctness of intent, actual DB result and latency on Qwen; use Gemini if explicitly configured for hosted demo.
- Optional later: fee reminder drafts that user copies manually, generated from safe template inputs; never auto-send.

### Environment contract

Use provided `.env.example`, copy to `.env.local` locally and enter own values. Keep Gemini API key empty in source. No credentials necessary for local Ollama. Only NEXT_PUBLIC-prefixed Supabase URL and publishable key are meant for browser; service-role/secret credentials are never public or needed for ordinary CRUD.

## 11. Repository structure

```text
institute-management-lite/
  README.md
  INSTITUTE_MANAGEMENT_SPEC.md
  .env.example
  .gitignore
  docs/
    PROGRESS.md
    DB_CONTRACT.md
  app/
    (auth)/login/page.tsx
    (dashboard)/
      layout.tsx
      dashboard/page.tsx
      enquiries/page.tsx
      courses/page.tsx
      batches/page.tsx
      students/page.tsx
      students/[id]/page.tsx
      attendance/page.tsx
      fees/page.tsx
      reports/page.tsx
      assistant/page.tsx
      settings/page.tsx
    api/
      enquiries/...
      courses/...
      batches/...
      students/...
      attendance/...
      fees/...
      payments/...
      dashboard/...
      reports/...
      ai/ask/route.ts
  components/
    ui/
    layout/
    dashboard/
    enquiries/
    students/
    attendance/
    fees/
    assistant/
  lib/
    supabase/client.ts
    supabase/server.ts
    auth/...
    db/database.types.ts
    domain/...
    validation/...
    ai/provider.ts
    ai/ollama.ts
    ai/gemini.ts
    ai/intent-schema.ts
    ai/query-handlers.ts
  supabase/
    config.toml
    migrations/
    seed.sql
    tests/
  tests/
    unit/
    e2e/
  package.json
  package-lock.json
```

## 12. Final acceptance checklist

- [ ] Independent PostgreSQL project and migrations; constraints and RLS verified.
- [ ] Authenticated admin/staff can use permitted operations, other users cannot access workspace.
- [ ] Create enquiry and convert it once.
- [ ] Add direct student admission with batch.
- [ ] Mark batch attendance and see persisted history after reload.
- [ ] Correct attendance rate and separate unmarked/leave count.
- [ ] ₹15,000 fee with ₹10,000 payment yields ₹5,000 outstanding.
- [ ] Remaining payment yields zero due; overpayment and duplicate submits rejected.
- [ ] Voided payment updates actual totals with audit reason.
- [ ] Dashboard and reports reflect real changes and date/batch filters.
- [ ] Qwen correctly answers basic read-only questions based on actual data.
- [ ] Unsupported AI requests refuse or clarify, not execute.
- [ ] Disabling AI does not stop core management workflows.
- [ ] No real student/guardian data in demo; no credentials in repository.
- [ ] Desktop/mobile UI checked with Playwright/browser.
- [ ] Clean lint, typecheck, unit, DB and end-to-end test results; build passes.
- [ ] Hosted demo link tested from private browser, including restart/reload persistence.
- [ ] README matches real commands and includes reviewer instructions.

## 13. Reviewer walkthrough

1. Sign in to fictional Summit Learning Centre.
2. Add fictional enquiry Aarav Demo; convert to Mathematics Batch A with ₹15,000 fee.
3. Open attendance, select batch and date, mark present and save.
4. Open fees, record ₹10,000 as manual UPI transaction; see ₹5,000 due.
5. Open dashboard and reports, inspect updated collections and dues.
6. Ask assistant “Which students have outstanding fees?” Verify Aarav Demo appears with the exact balance.
7. Record remaining ₹5,000; verify zero due and updated answer.
8. Reload the application; confirm persistence.

## 14. References for implementation

- Original Auraa Media Studio brief, `Dhruv_AI_Products_Pick_3.pdf`, pages 1–2.
- Next.js App Router: https://nextjs.org/docs/app
- Supabase Auth for Next.js: https://supabase.com/docs/guides/auth/quickstarts/nextjs
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase CLI: https://supabase.com/docs/reference/cli
- Ollama Qwen2.5: https://ollama.com/library/qwen2.5
- Ollama structured outputs: https://docs.ollama.com/capabilities/structured-outputs
- Ollama chat endpoint: https://docs.ollama.com/api/chat
- Gemini structured outputs: https://ai.google.dev/gemini-api/docs/structured-output
- Gemini keys: https://ai.google.dev/gemini-api/docs/api-key
- Vercel deployment: https://vercel.com/docs

**Implementation starts with Phase 1 only.** Deliver the SQL migrations, fictional seed and database tests before beginning the frontend.
