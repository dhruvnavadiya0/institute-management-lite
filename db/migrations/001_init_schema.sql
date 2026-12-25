-- Migration 001: Core relational schema, enums, composite workspace FKs, constraints, indexes, and views
-- Adapted for Neon PostgreSQL (standalone users + workspace_members instead of Supabase auth.users)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.enquiry_status AS ENUM ('new', 'contacted', 'interested', 'converted', 'lost');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.enrollment_status AS ENUM ('active', 'completed', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'late', 'leave');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('cash', 'upi', 'bank_transfer', 'card', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('posted', 'voided');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.workspace_role AS ENUM ('admin', 'staff');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 2. Trigger helper for updated_at
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Users & Workspaces
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (length(btrim(email)) > 0),
  password_hash text NOT NULL CHECK (length(btrim(password_hash)) > 0),
  full_name text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata' CHECK (length(btrim(timezone)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.workspace_members (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role public.workspace_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

DROP TRIGGER IF EXISTS trg_workspace_members_updated_at ON public.workspace_members;
CREATE TRIGGER trg_workspace_members_updated_at
  BEFORE UPDATE ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Operational Tables (composite workspace_id FKs for tenant integrity)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_courses_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_courses_workspace_name UNIQUE (workspace_id, name)
);

DROP TRIGGER IF EXISTS trg_courses_updated_at ON public.courses;
CREATE TRIGGER trg_courses_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  schedule_text text NOT NULL DEFAULT '',
  fee_paise bigint NOT NULL CHECK (fee_paise >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_batches_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_batches_workspace_course_name UNIQUE (workspace_id, course_id, name),
  CONSTRAINT fk_batches_course FOREIGN KEY (workspace_id, course_id)
    REFERENCES public.courses(workspace_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_batches_updated_at ON public.batches;
CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  admission_no text NOT NULL CHECK (length(btrim(admission_no)) > 0),
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  contact text NOT NULL CHECK (length(btrim(contact)) > 0),
  guardian_name text NULL,
  guardian_contact text NULL,
  admitted_on date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_students_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_students_workspace_admission_no UNIQUE (workspace_id, admission_no)
);

DROP TRIGGER IF EXISTS trg_students_updated_at ON public.students;
CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  contact text NOT NULL CHECK (length(btrim(contact)) > 0),
  interested_course_id uuid NULL,
  source text NOT NULL DEFAULT 'walk_in' CHECK (length(btrim(source)) > 0),
  notes text NOT NULL DEFAULT '',
  status public.enquiry_status NOT NULL DEFAULT 'new',
  converted_student_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_enquiries_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_enquiries_converted_student_id UNIQUE (converted_student_id),
  CONSTRAINT fk_enquiries_course FOREIGN KEY (workspace_id, interested_course_id)
    REFERENCES public.courses(workspace_id, id) ON DELETE SET NULL,
  CONSTRAINT fk_enquiries_converted_student FOREIGN KEY (workspace_id, converted_student_id)
    REFERENCES public.students(workspace_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_enquiries_conversion_state CHECK (
    (status = 'converted' AND converted_student_id IS NOT NULL) OR
    (status <> 'converted' AND converted_student_id IS NULL)
  )
);

DROP TRIGGER IF EXISTS trg_enquiries_updated_at ON public.enquiries;
CREATE TRIGGER trg_enquiries_updated_at
  BEFORE UPDATE ON public.enquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  joined_on date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  left_on date NULL,
  status public.enrollment_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_enrollments_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_enrollments_workspace_student_batch UNIQUE (workspace_id, student_id, batch_id),
  CONSTRAINT fk_enrollments_student FOREIGN KEY (workspace_id, student_id)
    REFERENCES public.students(workspace_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_enrollments_batch FOREIGN KEY (workspace_id, batch_id)
    REFERENCES public.batches(workspace_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_enrollments_dates CHECK (left_on IS NULL OR left_on >= joined_on)
);

DROP TRIGGER IF EXISTS trg_enrollments_updated_at ON public.enrollments;
CREATE TRIGGER trg_enrollments_updated_at
  BEFORE UPDATE ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL,
  attendance_date date NOT NULL,
  status public.attendance_status NOT NULL,
  marked_by uuid NOT NULL REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_attendance_workspace_enrollment_date UNIQUE (workspace_id, enrollment_id, attendance_date),
  CONSTRAINT fk_attendance_enrollment FOREIGN KEY (workspace_id, enrollment_id)
    REFERENCES public.enrollments(workspace_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.fee_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL,
  label text NOT NULL CHECK (length(btrim(label)) > 0),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  due_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_fee_obligations_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_fee_obligations_workspace_enrollment_label UNIQUE (workspace_id, enrollment_id, label),
  CONSTRAINT fk_fee_obligations_enrollment FOREIGN KEY (workspace_id, enrollment_id)
    REFERENCES public.enrollments(workspace_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_fee_obligations_updated_at ON public.fee_obligations;
CREATE TRIGGER trg_fee_obligations_updated_at
  BEFORE UPDATE ON public.fee_obligations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  obligation_id uuid NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  paid_at timestamptz NOT NULL DEFAULT now(),
  method public.payment_method NOT NULL,
  reference text NOT NULL CHECK (length(btrim(reference)) > 0),
  idempotency_key text NOT NULL CHECK (length(btrim(idempotency_key)) > 0),
  recorded_by uuid NOT NULL REFERENCES public.users(id),
  status public.payment_status NOT NULL DEFAULT 'posted',
  voided_at timestamptz NULL,
  voided_by uuid NULL REFERENCES public.users(id),
  void_reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_payments_workspace_id UNIQUE (workspace_id, id),
  CONSTRAINT uq_payments_workspace_reference UNIQUE (workspace_id, reference),
  CONSTRAINT uq_payments_workspace_idempotency UNIQUE (workspace_id, idempotency_key),
  CONSTRAINT fk_payments_obligation FOREIGN KEY (workspace_id, obligation_id)
    REFERENCES public.fee_obligations(workspace_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_payments_void_state CHECK (
    (status = 'posted' AND voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR
    (status = 'voided' AND voided_at IS NOT NULL AND voided_by IS NOT NULL AND length(btrim(void_reason)) > 0)
  )
);

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES public.users(id),
  entity_type text NOT NULL CHECK (length(btrim(entity_type)) > 0),
  entity_id uuid NOT NULL,
  action text NOT NULL CHECK (length(btrim(action)) > 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 5. Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_workspace_members_user_id ON public.workspace_members (user_id);
CREATE INDEX IF NOT EXISTS idx_courses_workspace_active ON public.courses (workspace_id, active);
CREATE INDEX IF NOT EXISTS idx_batches_workspace_active ON public.batches (workspace_id, active);
CREATE INDEX IF NOT EXISTS idx_batches_workspace_course ON public.batches (workspace_id, course_id);
CREATE INDEX IF NOT EXISTS idx_students_workspace_name ON public.students (workspace_id, full_name);
CREATE INDEX IF NOT EXISTS idx_students_workspace_active ON public.students (workspace_id, active);
CREATE INDEX IF NOT EXISTS idx_enquiries_workspace_status ON public.enquiries (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_enquiries_workspace_name ON public.enquiries (workspace_id, full_name);
CREATE INDEX IF NOT EXISTS idx_enrollments_workspace_batch_status ON public.enrollments (workspace_id, batch_id, status);
CREATE INDEX IF NOT EXISTS idx_enrollments_workspace_student ON public.enrollments (workspace_id, student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_workspace_date ON public.attendance (workspace_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_workspace_enrollment_date ON public.attendance (workspace_id, enrollment_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_fee_obligations_workspace_due_date ON public.fee_obligations (workspace_id, due_date);
CREATE INDEX IF NOT EXISTS idx_fee_obligations_workspace_enrollment ON public.fee_obligations (workspace_id, enrollment_id);
CREATE INDEX IF NOT EXISTS idx_payments_workspace_obligation_status ON public.payments (workspace_id, obligation_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_workspace_paid_at ON public.payments (workspace_id, paid_at);
CREATE INDEX IF NOT EXISTS idx_audit_events_workspace_occurred ON public.audit_events (workspace_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_workspace_entity ON public.audit_events (workspace_id, entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- 6. Views
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_fee_balances AS
SELECT
  fo.id AS obligation_id,
  fo.workspace_id,
  fo.enrollment_id,
  e.student_id,
  e.batch_id,
  fo.label,
  fo.due_date,
  fo.amount_paise,
  COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'posted'), 0)::bigint AS posted_paid_paise,
  GREATEST(
    fo.amount_paise - COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'posted'), 0),
    0
  )::bigint AS outstanding_paise,
  CASE
    WHEN COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'posted'), 0) >= fo.amount_paise THEN 'paid'
    WHEN COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'posted'), 0) > 0 THEN 'partial'
    ELSE 'unpaid'
  END AS payment_status,
  (
    GREATEST(
      fo.amount_paise - COALESCE(SUM(p.amount_paise) FILTER (WHERE p.status = 'posted'), 0),
      0
    ) > 0
    AND fo.due_date < (now() AT TIME ZONE COALESCE(w.timezone, 'Asia/Kolkata'))::date
  ) AS overdue
FROM public.fee_obligations fo
JOIN public.workspaces w
  ON w.id = fo.workspace_id
JOIN public.enrollments e
  ON e.workspace_id = fo.workspace_id
 AND e.id = fo.enrollment_id
LEFT JOIN public.payments p
  ON p.workspace_id = fo.workspace_id
 AND p.obligation_id = fo.id
GROUP BY
  fo.id,
  fo.workspace_id,
  fo.enrollment_id,
  e.student_id,
  e.batch_id,
  fo.label,
  fo.due_date,
  fo.amount_paise,
  w.timezone;
