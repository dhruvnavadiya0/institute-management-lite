# Database Contract & Auth Bootstrap (Phase 1)

This document records the authoritative Phase 1 PostgreSQL schema, RPC contracts, RLS rules, and demo authentication bootstrap for **Institute Management Lite (ClassDesk)**.

## 1. Migrations

1. `supabase/migrations/20261222000100_init_schema.sql`
   - Enums: `enquiry_status`, `enrollment_status`, `attendance_status`, `payment_method`, `payment_status`, `workspace_role`
   - Tables: `workspaces`, `workspace_members`, `courses`, `batches`, `students`, `enquiries`, `enrollments`, `attendance`, `fee_obligations`, `payments`, `audit_events`
   - Composite foreign keys `(workspace_id, <fk_id>)` to guarantee cross-workspace integrity at the constraint layer.
   - Money stored as integer `bigint` paise (`amount_paise`, `fee_paise`).
   - View: `v_fee_balances` (`WITH (security_invoker = true)`), deriving `posted_paid_paise`, `outstanding_paise`, `payment_status` (`unpaid` | `partial` | `paid`), and `overdue` using institute local date (`Asia/Kolkata`).

2. `supabase/migrations/20261222000200_rls_and_auth.sql`
   - Enables RLS on all 11 tables; revokes all `anon` table privileges.
   - Helper functions (`SECURITY DEFINER`, `SET search_path = public, pg_temp`):
     - `is_workspace_member(p_workspace_id uuid)`
     - `has_workspace_role(p_workspace_id uuid, p_roles workspace_role[])`
     - `current_institute_date(p_workspace_id uuid)`
   - Least-privilege policies:
     - `courses`, `batches`: readable by members, writable by `admin` only.
     - `enquiries`, `students`, `enrollments`, `attendance`, `fee_obligations`: readable/writable by `admin` and `staff`.
     - `payments`: `SELECT` only for members; all writes go through `record_payment` and `void_payment` RPCs.
     - `audit_events`: append-only (`SELECT`, `INSERT` only).

3. `supabase/migrations/20261222000300_rpcs.sql`
   - `admit_student(...)`: atomic student + enrollment + optional fee obligation (omitted when `p_fee_paise = 0`) + optional enquiry conversion (`FOR UPDATE` lock, rejects `converted` or `lost`) + audit events.
   - `save_attendance(...)`: bulk upsert by `(workspace_id, enrollment_id, attendance_date)`; rejects future dates and ineligible enrollments.
   - `record_payment(...)`: locks `fee_obligations` `FOR UPDATE`, enforces idempotency key (replay returns original result; payload mismatch raises `23505`), rejects overpayment, inserts `posted` payment + audit event.
   - `void_payment(...)`: `admin`-only, locks payment `FOR UPDATE`, requires nonblank reason, marks `voided` once + audit event.
   - `get_dashboard_metrics(p_workspace_id)`: workspace-scoped operational totals using institute timezone.

## 2. Authentication Bootstrap (No Hardcoded Passwords in Repo)

`supabase/seed.sql` seeds **Summit Learning Centre** (`11111111-1111-4111-8111-111111111111`) with a non-login system actor (`seed-system@summit-demo.invalid`) for FK integrity.

To provision actual login accounts for local development or hosted demo:

1. Create two users in **Supabase Auth** (via Supabase Studio -> Authentication -> Users, or Admin API `supabase.auth.admin.createUser`) with your chosen passwords:
   - e.g. `admin@summit-demo.local` (Admin)
   - e.g. `staff@summit-demo.local` (Staff)
2. Assign their workspace roles via SQL (using a privileged DB session / Supabase SQL Editor):

```sql
INSERT INTO public.workspace_members (workspace_id, user_id, role)
VALUES
  ('11111111-1111-4111-8111-111111111111', '<ADMIN_USER_UUID>', 'admin'),
  ('11111111-1111-4111-8111-111111111111', '<STAFF_USER_UUID>', 'staff')
ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role;
```

## 3. Seed Summary (`supabase/seed.sql`)

- **Workspace:** 1 (`Summit Learning Centre`, `Asia/Kolkata`)
- **Courses:** 3 (`Mathematics Foundation`, `Physics Mastery`, `Chemistry Core`)
- **Batches:** 4 (`Mathematics Batch A`, `Mathematics Batch B`, `Physics Evening`, `Chemistry Weekend`)
- **Students:** 16 (`SLC-2026-001` .. `SLC-2026-016`)
- **Enquiries:** 6 (`1 converted`, `2 new`, `1 contacted`, `1 interested`, `1 lost`)
- **Enrollments:** 16 active
- **Fee obligations:** 16 (`5 paid`, `4 partial`, `2 overdue unpaid`, `5 unpaid`)
- **Payments:** 9 `posted` (₹1,06,00,000? -> ₹1,06,000 = `10,600,000` paise) + 1 `voided` (`1,500,000` paise)
