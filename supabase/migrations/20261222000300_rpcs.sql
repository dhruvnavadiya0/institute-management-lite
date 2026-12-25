-- Phase 1: Transactional RPCs and server-side metrics
-- Institute Management Lite (ClassDesk)

-- ---------------------------------------------------------------------------
-- 1. admit_student: atomic student + enrollment + optional fee obligation + optional enquiry conversion
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admit_student(
  p_workspace_id uuid,
  p_admission_no text,
  p_full_name text,
  p_contact text,
  p_batch_id uuid,
  p_guardian_name text DEFAULT NULL,
  p_guardian_contact text DEFAULT NULL,
  p_admitted_on date DEFAULT NULL,
  p_fee_paise bigint DEFAULT 0,
  p_due_date date DEFAULT NULL,
  p_fee_label text DEFAULT 'Course Fee',
  p_enquiry_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_today date;
  v_admitted_on date;
  v_due_date date;
  v_batch_active boolean;
  v_enquiry public.enquiries%ROWTYPE;
  v_student_id uuid;
  v_enrollment_id uuid;
  v_obligation_id uuid := NULL;
BEGIN
  IF v_actor IS NULL OR NOT public.has_workspace_role(p_workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]) THEN
    RAISE EXCEPTION 'Unauthorized: admin or staff role required for workspace'
      USING ERRCODE = '42501';
  END IF;

  IF p_fee_paise IS NULL OR p_fee_paise < 0 THEN
    RAISE EXCEPTION 'Fee amount must be non-negative'
      USING ERRCODE = '22023';
  END IF;

  SELECT b.active INTO v_batch_active
  FROM public.batches b
  WHERE b.workspace_id = p_workspace_id
    AND b.id = p_batch_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found in workspace'
      USING ERRCODE = '23503';
  END IF;

  IF NOT v_batch_active THEN
    RAISE EXCEPTION 'Cannot admit student into an inactive batch'
      USING ERRCODE = '22023';
  END IF;

  v_today := public.current_institute_date(p_workspace_id);
  v_admitted_on := COALESCE(p_admitted_on, v_today);
  v_due_date := COALESCE(p_due_date, v_admitted_on);

  IF p_enquiry_id IS NOT NULL THEN
    SELECT * INTO v_enquiry
    FROM public.enquiries e
    WHERE e.workspace_id = p_workspace_id
      AND e.id = p_enquiry_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Enquiry not found in workspace'
        USING ERRCODE = '23503';
    END IF;

    IF v_enquiry.status = 'converted' THEN
      RAISE EXCEPTION 'Enquiry has already been converted'
        USING ERRCODE = '23505';
    END IF;

    IF v_enquiry.status = 'lost' THEN
      RAISE EXCEPTION 'Lost enquiry cannot be converted directly'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.students (
    workspace_id,
    admission_no,
    full_name,
    contact,
    guardian_name,
    guardian_contact,
    admitted_on,
    active
  )
  VALUES (
    p_workspace_id,
    btrim(p_admission_no),
    btrim(p_full_name),
    btrim(p_contact),
    NULLIF(btrim(p_guardian_name), ''),
    NULLIF(btrim(p_guardian_contact), ''),
    v_admitted_on,
    true
  )
  RETURNING id INTO v_student_id;

  INSERT INTO public.enrollments (
    workspace_id,
    student_id,
    batch_id,
    joined_on,
    status
  )
  VALUES (
    p_workspace_id,
    v_student_id,
    p_batch_id,
    v_admitted_on,
    'active'
  )
  RETURNING id INTO v_enrollment_id;

  IF p_fee_paise > 0 THEN
    INSERT INTO public.fee_obligations (
      workspace_id,
      enrollment_id,
      label,
      amount_paise,
      due_date
    )
    VALUES (
      p_workspace_id,
      v_enrollment_id,
      COALESCE(NULLIF(btrim(p_fee_label), ''), 'Course Fee'),
      p_fee_paise,
      v_due_date
    )
    RETURNING id INTO v_obligation_id;
  END IF;

  IF p_enquiry_id IS NOT NULL THEN
    UPDATE public.enquiries
    SET status = 'converted',
        converted_student_id = v_student_id
    WHERE workspace_id = p_workspace_id
      AND id = p_enquiry_id;

    INSERT INTO public.audit_events (
      workspace_id,
      actor_user_id,
      entity_type,
      entity_id,
      action,
      metadata
    )
    VALUES (
      p_workspace_id,
      v_actor,
      'enquiry',
      p_enquiry_id,
      'enquiry.converted',
      jsonb_build_object(
        'student_id', v_student_id,
        'batch_id', p_batch_id
      )
    );
  END IF;

  INSERT INTO public.audit_events (
    workspace_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  )
  VALUES (
    p_workspace_id,
    v_actor,
    'student',
    v_student_id,
    'student.admitted',
    jsonb_build_object(
      'enrollment_id', v_enrollment_id,
      'batch_id', p_batch_id,
      'obligation_id', v_obligation_id,
      'fee_paise', p_fee_paise
    )
  );

  RETURN jsonb_build_object(
    'student_id', v_student_id,
    'enrollment_id', v_enrollment_id,
    'obligation_id', v_obligation_id,
    'enquiry_id', p_enquiry_id
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. save_attendance: bulk atomic upsert for eligible batch roster on date
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_attendance(
  p_workspace_id uuid,
  p_batch_id uuid,
  p_attendance_date date,
  p_records jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_today date;
  v_rec jsonb;
  v_enrollment_id uuid;
  v_status public.attendance_status;
  v_eligible boolean;
  v_saved_count integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT public.has_workspace_role(p_workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]) THEN
    RAISE EXCEPTION 'Unauthorized: admin or staff role required for workspace'
      USING ERRCODE = '42501';
  END IF;

  IF p_attendance_date IS NULL THEN
    RAISE EXCEPTION 'Attendance date is required'
      USING ERRCODE = '22023';
  END IF;

  v_today := public.current_institute_date(p_workspace_id);
  IF p_attendance_date > v_today THEN
    RAISE EXCEPTION 'Cannot mark attendance for a future date (% > %)', p_attendance_date, v_today
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.batches b
    WHERE b.workspace_id = p_workspace_id
      AND b.id = p_batch_id
  ) THEN
    RAISE EXCEPTION 'Batch not found in workspace'
      USING ERRCODE = '23503';
  END IF;

  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'array' THEN
    RAISE EXCEPTION 'Attendance records must be a JSON array'
      USING ERRCODE = '22023';
  END IF;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(p_records)
  LOOP
    v_enrollment_id := (v_rec->>'enrollment_id')::uuid;
    v_status := (v_rec->>'status')::public.attendance_status;

    SELECT EXISTS (
      SELECT 1
      FROM public.enrollments e
      JOIN public.students s
        ON s.workspace_id = e.workspace_id
       AND s.id = e.student_id
      WHERE e.workspace_id = p_workspace_id
        AND e.id = v_enrollment_id
        AND e.batch_id = p_batch_id
        AND e.joined_on <= p_attendance_date
        AND (e.left_on IS NULL OR e.left_on >= p_attendance_date)
        AND (e.status = 'active' OR e.left_on IS NOT NULL)
    ) INTO v_eligible;

    IF NOT v_eligible THEN
      RAISE EXCEPTION 'Enrollment % is not eligible for batch % on %', v_enrollment_id, p_batch_id, p_attendance_date
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.attendance (
      workspace_id,
      enrollment_id,
      attendance_date,
      status,
      marked_by
    )
    VALUES (
      p_workspace_id,
      v_enrollment_id,
      p_attendance_date,
      v_status,
      v_actor
    )
    ON CONFLICT (workspace_id, enrollment_id, attendance_date)
    DO UPDATE SET
      status = EXCLUDED.status,
      marked_by = EXCLUDED.marked_by,
      updated_at = now();

    v_saved_count := v_saved_count + 1;
  END LOOP;

  INSERT INTO public.audit_events (
    workspace_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  )
  VALUES (
    p_workspace_id,
    v_actor,
    'batch',
    p_batch_id,
    'attendance.saved',
    jsonb_build_object(
      'attendance_date', p_attendance_date,
      'saved_count', v_saved_count
    )
  );

  RETURN jsonb_build_object(
    'saved_count', v_saved_count,
    'attendance_date', p_attendance_date,
    'batch_id', p_batch_id
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. record_payment: transactional balance check, lock, idempotency, audit
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_payment(
  p_workspace_id uuid,
  p_obligation_id uuid,
  p_amount_paise bigint,
  p_method public.payment_method,
  p_reference text,
  p_idempotency_key text,
  p_paid_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_obligation public.fee_obligations%ROWTYPE;
  v_existing public.payments%ROWTYPE;
  v_posted_paid bigint;
  v_remaining bigint;
  v_payment_id uuid;
  v_new_outstanding bigint;
BEGIN
  IF v_actor IS NULL OR NOT public.has_workspace_role(p_workspace_id, ARRAY['admin', 'staff']::public.workspace_role[]) THEN
    RAISE EXCEPTION 'Unauthorized: admin or staff role required for workspace'
      USING ERRCODE = '42501';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive'
      USING ERRCODE = '22023';
  END IF;

  IF p_reference IS NULL OR length(btrim(p_reference)) = 0 THEN
    RAISE EXCEPTION 'Payment reference is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR length(btrim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'Idempotency key is required'
      USING ERRCODE = '22023';
  END IF;

  -- Lock the obligation row first to serialize concurrent payments
  SELECT * INTO v_obligation
  FROM public.fee_obligations fo
  WHERE fo.workspace_id = p_workspace_id
    AND fo.id = p_obligation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fee obligation not found in workspace'
      USING ERRCODE = '23503';
  END IF;

  -- Check idempotency key
  SELECT * INTO v_existing
  FROM public.payments p
  WHERE p.workspace_id = p_workspace_id
    AND p.idempotency_key = btrim(p_idempotency_key);

  IF FOUND THEN
    IF v_existing.obligation_id = p_obligation_id
       AND v_existing.amount_paise = p_amount_paise
       AND v_existing.method = p_method THEN
      SELECT COALESCE(SUM(p.amount_paise), 0)::bigint INTO v_posted_paid
      FROM public.payments p
      WHERE p.workspace_id = p_workspace_id
        AND p.obligation_id = p_obligation_id
        AND p.status = 'posted';

      RETURN jsonb_build_object(
        'payment_id', v_existing.id,
        'reference', v_existing.reference,
        'amount_paise', v_existing.amount_paise,
        'obligation_id', v_existing.obligation_id,
        'outstanding_paise', GREATEST(v_obligation.amount_paise - v_posted_paid, 0),
        'idempotent_replay', true
      );
    ELSE
      RAISE EXCEPTION 'Idempotency key already used with different payment payload'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  SELECT COALESCE(SUM(p.amount_paise), 0)::bigint INTO v_posted_paid
  FROM public.payments p
  WHERE p.workspace_id = p_workspace_id
    AND p.obligation_id = p_obligation_id
    AND p.status = 'posted';

  v_remaining := v_obligation.amount_paise - v_posted_paid;

  IF p_amount_paise > v_remaining THEN
    RAISE EXCEPTION 'Overpayment rejected: payment % exceeds remaining balance %', p_amount_paise, v_remaining
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.payments (
    workspace_id,
    obligation_id,
    amount_paise,
    paid_at,
    method,
    reference,
    idempotency_key,
    recorded_by,
    status
  )
  VALUES (
    p_workspace_id,
    p_obligation_id,
    p_amount_paise,
    COALESCE(p_paid_at, now()),
    p_method,
    btrim(p_reference),
    btrim(p_idempotency_key),
    v_actor,
    'posted'
  )
  RETURNING id INTO v_payment_id;

  v_new_outstanding := v_remaining - p_amount_paise;

  INSERT INTO public.audit_events (
    workspace_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  )
  VALUES (
    p_workspace_id,
    v_actor,
    'payment',
    v_payment_id,
    'payment.recorded',
    jsonb_build_object(
      'obligation_id', p_obligation_id,
      'amount_paise', p_amount_paise,
      'method', p_method,
      'reference', btrim(p_reference)
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'reference', btrim(p_reference),
    'amount_paise', p_amount_paise,
    'obligation_id', p_obligation_id,
    'outstanding_paise', v_new_outstanding,
    'idempotent_replay', false
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. void_payment: admin-only audited void
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.void_payment(
  p_workspace_id uuid,
  p_payment_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_payment public.payments%ROWTYPE;
  v_voided_at timestamptz := now();
BEGIN
  IF v_actor IS NULL OR NOT public.has_workspace_role(p_workspace_id, ARRAY['admin']::public.workspace_role[]) THEN
    RAISE EXCEPTION 'Unauthorized: admin role required to void payments'
      USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Void reason is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments p
  WHERE p.workspace_id = p_workspace_id
    AND p.id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found in workspace'
      USING ERRCODE = '23503';
  END IF;

  IF v_payment.status = 'voided' THEN
    RAISE EXCEPTION 'Payment is already voided'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.payments
  SET status = 'voided',
      voided_at = v_voided_at,
      voided_by = v_actor,
      void_reason = btrim(p_reason)
  WHERE workspace_id = p_workspace_id
    AND id = p_payment_id;

  INSERT INTO public.audit_events (
    workspace_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    metadata
  )
  VALUES (
    p_workspace_id,
    v_actor,
    'payment',
    p_payment_id,
    'payment.voided',
    jsonb_build_object(
      'obligation_id', v_payment.obligation_id,
      'amount_paise', v_payment.amount_paise,
      'reason', btrim(p_reason)
    )
  );

  RETURN jsonb_build_object(
    'payment_id', p_payment_id,
    'status', 'voided',
    'voided_at', v_voided_at
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. get_dashboard_metrics: workspace-scoped operational metrics
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dashboard_metrics(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tz text;
  v_today date;
  v_month_start date;
  v_active_students bigint;
  v_outstanding_paise bigint;
  v_overdue_paise bigint;
  v_collections_month_paise bigint;
  v_unresolved_enquiries bigint;
  v_eligible_today bigint;
  v_present_today bigint;
  v_absent_today bigint;
  v_late_today bigint;
  v_leave_today bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_member(p_workspace_id) THEN
    RAISE EXCEPTION 'Unauthorized: workspace membership required'
      USING ERRCODE = '42501';
  END IF;

  SELECT w.timezone INTO v_tz
  FROM public.workspaces w
  WHERE w.id = p_workspace_id;

  v_tz := COALESCE(v_tz, 'Asia/Kolkata');
  v_today := (now() AT TIME ZONE v_tz)::date;
  v_month_start := date_trunc('month', v_today)::date;

  SELECT COUNT(DISTINCT e.student_id)::bigint INTO v_active_students
  FROM public.enrollments e
  JOIN public.students s
    ON s.workspace_id = e.workspace_id
   AND s.id = e.student_id
  WHERE e.workspace_id = p_workspace_id
    AND e.status = 'active'
    AND s.active = true;

  SELECT
    COALESCE(SUM(v.outstanding_paise), 0)::bigint,
    COALESCE(SUM(v.outstanding_paise) FILTER (WHERE v.overdue), 0)::bigint
  INTO v_outstanding_paise, v_overdue_paise
  FROM public.v_fee_balances v
  WHERE v.workspace_id = p_workspace_id;

  SELECT COALESCE(SUM(p.amount_paise), 0)::bigint INTO v_collections_month_paise
  FROM public.payments p
  WHERE p.workspace_id = p_workspace_id
    AND p.status = 'posted'
    AND (p.paid_at AT TIME ZONE v_tz)::date >= v_month_start
    AND (p.paid_at AT TIME ZONE v_tz)::date <= v_today;

  SELECT COUNT(*)::bigint INTO v_unresolved_enquiries
  FROM public.enquiries eq
  WHERE eq.workspace_id = p_workspace_id
    AND eq.status IN ('new', 'contacted', 'interested');

  SELECT COUNT(*)::bigint INTO v_eligible_today
  FROM public.enrollments e
  JOIN public.students s
    ON s.workspace_id = e.workspace_id
   AND s.id = e.student_id
  WHERE e.workspace_id = p_workspace_id
    AND e.status = 'active'
    AND s.active = true
    AND e.joined_on <= v_today
    AND (e.left_on IS NULL OR e.left_on >= v_today);

  SELECT
    COUNT(*) FILTER (WHERE a.status = 'present')::bigint,
    COUNT(*) FILTER (WHERE a.status = 'absent')::bigint,
    COUNT(*) FILTER (WHERE a.status = 'late')::bigint,
    COUNT(*) FILTER (WHERE a.status = 'leave')::bigint
  INTO v_present_today, v_absent_today, v_late_today, v_leave_today
  FROM public.attendance a
  WHERE a.workspace_id = p_workspace_id
    AND a.attendance_date = v_today;

  RETURN jsonb_build_object(
    'institute_date', v_today,
    'timezone', v_tz,
    'active_students_count', v_active_students,
    'outstanding_fees_paise', v_outstanding_paise,
    'overdue_fees_paise', v_overdue_paise,
    'collections_this_month_paise', v_collections_month_paise,
    'unresolved_enquiries_count', v_unresolved_enquiries,
    'today_attendance', jsonb_build_object(
      'eligible_total', v_eligible_today,
      'present', v_present_today,
      'absent', v_absent_today,
      'late', v_late_today,
      'leave', v_leave_today,
      'marked_total', (v_present_today + v_absent_today + v_late_today + v_leave_today),
      'unmarked', GREATEST(v_eligible_today - (v_present_today + v_absent_today + v_late_today + v_leave_today), 0)
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Revoke public execute and grant only to authenticated / service_role
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admit_student(uuid, text, text, text, uuid, text, text, date, bigint, date, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admit_student(uuid, text, text, text, uuid, text, text, date, bigint, date, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.save_attendance(uuid, uuid, date, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_attendance(uuid, uuid, date, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_payment(uuid, uuid, bigint, public.payment_method, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_payment(uuid, uuid, bigint, public.payment_method, text, text, timestamptz) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.void_payment(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.void_payment(uuid, uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_dashboard_metrics(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_metrics(uuid) TO authenticated, service_role;
