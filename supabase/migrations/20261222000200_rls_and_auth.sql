-- Phase 1: Row-Level Security, helper functions, and least-privilege grants
-- Institute Management Lite (ClassDesk)

-- ---------------------------------------------------------------------------
-- 1. Helper functions (safe search_path, explicit membership/role checks)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_workspace_member(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_workspace_role(
  p_workspace_id uuid,
  p_roles public.workspace_role[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = ANY(p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.current_institute_date(p_workspace_id uuid DEFAULT NULL)
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (
    now() AT TIME ZONE COALESCE(
      (SELECT w.timezone FROM public.workspaces w WHERE w.id = p_workspace_id),
      'Asia/Kolkata'
    )
  )::date;
$$;

REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_workspace_role(uuid, public.workspace_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_workspace_role(uuid, public.workspace_role[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_institute_date(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_institute_date(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS on all operational tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. Explicit table/view privileges (no anon access to operational data)
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;

GRANT SELECT ON public.workspaces TO authenticated;
GRANT SELECT ON public.workspace_members TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.courses TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.batches TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.enquiries TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.students TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.enrollments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.attendance TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.fee_obligations TO authenticated;
-- Payments are mutated strictly via record_payment / void_payment RPCs
GRANT SELECT ON public.payments TO authenticated;
-- Audit events are append-only
GRANT SELECT, INSERT ON public.audit_events TO authenticated;

GRANT SELECT ON public.v_fee_balances TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. RLS Policies
-- ---------------------------------------------------------------------------

-- workspaces: members can read their own workspace
CREATE POLICY workspaces_select_member ON public.workspaces
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(id));

-- workspace_members: members can read membership list of their own workspace
CREATE POLICY workspace_members_select_member ON public.workspace_members
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- courses: all members read; admin only writes
CREATE POLICY courses_select_member ON public.courses
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY courses_insert_admin ON public.courses
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']::public.workspace_role[]));

CREATE POLICY courses_update_admin ON public.courses
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']::public.workspace_role[]));

-- batches: all members read; admin only writes
CREATE POLICY batches_select_member ON public.batches
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY batches_insert_admin ON public.batches
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']::public.workspace_role[]));

CREATE POLICY batches_update_admin ON public.batches
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin']::public.workspace_role[]));

-- enquiries: admin & staff read/write within workspace
CREATE POLICY enquiries_select_member ON public.enquiries
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY enquiries_insert_staff ON public.enquiries
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

CREATE POLICY enquiries_update_staff ON public.enquiries
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

-- students: admin & staff read/write within workspace
CREATE POLICY students_select_member ON public.students
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY students_insert_staff ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

CREATE POLICY students_update_staff ON public.students
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

-- enrollments: admin & staff read/write within workspace
CREATE POLICY enrollments_select_member ON public.enrollments
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY enrollments_insert_staff ON public.enrollments
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

CREATE POLICY enrollments_update_staff ON public.enrollments
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

-- attendance: admin & staff read/write within workspace
CREATE POLICY attendance_select_member ON public.attendance
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY attendance_insert_staff ON public.attendance
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[])
    AND marked_by = auth.uid()
  );

CREATE POLICY attendance_update_staff ON public.attendance
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]))
  WITH CHECK (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[])
    AND marked_by = auth.uid()
  );

-- fee_obligations: members read; admin & staff insert/update
CREATE POLICY fee_obligations_select_member ON public.fee_obligations
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY fee_obligations_insert_staff ON public.fee_obligations
  FOR INSERT TO authenticated
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

CREATE POLICY fee_obligations_update_staff ON public.fee_obligations
  FOR UPDATE TO authenticated
  USING (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]));

-- payments: members read only; all mutations go through RPCs
CREATE POLICY payments_select_member ON public.payments
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- audit_events: members read; admin & staff append own actor events
CREATE POLICY audit_events_select_member ON public.audit_events
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY audit_events_insert_staff ON public.audit_events
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_workspace_role(workspace_id, ARRAY['admin', 'staff']::public.workspace_role[])
    AND actor_user_id = auth.uid()
  );
