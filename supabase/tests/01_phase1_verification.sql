BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(26);

-- ---------------------------------------------------------------------------
-- 1. Seed verification
-- ---------------------------------------------------------------------------
SELECT is((SELECT count(*)::int FROM public.workspaces), 1, 'Seed has 1 workspace');
SELECT is((SELECT count(*)::int FROM public.courses), 3, 'Seed has 3 courses');
SELECT is((SELECT count(*)::int FROM public.batches), 4, 'Seed has 4 batches');
SELECT is((SELECT count(*)::int FROM public.students), 16, 'Seed has 16 students');
SELECT is((SELECT count(*)::int FROM public.enquiries), 6, 'Seed has 6 enquiries');
SELECT is((SELECT count(*)::int FROM public.fee_obligations), 16, 'Seed has 16 fee obligations');

-- Seed voided payment on obligation o03 must be excluded from posted_paid_paise
SELECT is(
  (SELECT posted_paid_paise FROM public.v_fee_balances WHERE obligation_id = '66666666-6666-4666-8666-666666666603'),
  0::bigint,
  'Voided payment is excluded from v_fee_balances posted_paid_paise'
);

-- Seed partial payment on o02: 15,000 - 10,000 = 5,000 outstanding
SELECT is(
  (SELECT outstanding_paise FROM public.v_fee_balances WHERE obligation_id = '66666666-6666-4666-8666-666666666602'),
  500000::bigint,
  'Partial payment yields exact 500000 paise outstanding'
);

-- ---------------------------------------------------------------------------
-- 2. Cross-workspace composite FK integrity
-- ---------------------------------------------------------------------------
INSERT INTO public.workspaces (id, name, timezone)
VALUES ('99999999-9999-4999-8999-999999999999', 'Other Institute', 'Asia/Kolkata');

SELECT throws_ok(
  $$
    INSERT INTO public.batches (workspace_id, course_id, name, fee_paise)
    VALUES (
      '99999999-9999-4999-8999-999999999999',
      '22222222-2222-4222-8222-222222222201',
      'Cross Workspace Batch',
      100000
    )
  $$,
  '23503',
  NULL,
  'Composite FK rejects batch referencing course from another workspace'
);

-- ---------------------------------------------------------------------------
-- 3. Provision test auth users for RLS & RPC tests
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin-a@test.local', '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff-a@test.local', '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff-b@test.local', '{}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
  ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'admin'),
  ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'staff'),
  ('99999999-9999-4999-8999-999999999999', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', 'staff');

-- Test anon access blocked
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT count(*) FROM public.students $$,
  '42501',
  NULL,
  'anon role cannot read students table'
);
RESET ROLE;

-- Test staff-b (workspace B) cannot read workspace A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.students WHERE workspace_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'Other workspace member sees 0 students from Summit Learning Centre'
);

SELECT throws_ok(
  $$
    SELECT public.admit_student(
      '11111111-1111-4111-8111-111111111111',
      'SLC-HACK-001',
      'Cross Tenant',
      '9000000999',
      '33333333-3333-4333-8333-333333333301'
    )
  $$,
  '42501',
  NULL,
  'Other workspace member cannot call admit_student on Summit Learning Centre'
);

-- Test staff-a (workspace A) permissions
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2","role":"authenticated"}', true);

-- Staff cannot insert courses (admin only)
SELECT throws_ok(
  $$
    INSERT INTO public.courses (workspace_id, name)
    VALUES ('11111111-1111-4111-8111-111111111111', 'Unauthorized Course')
  $$,
  '42501',
  NULL,
  'Staff cannot insert courses'
);

-- Staff cannot directly insert into payments
SELECT throws_ok(
  $$
    INSERT INTO public.payments (workspace_id, obligation_id, amount_paise, method, reference, idempotency_key, recorded_by)
    VALUES ('11111111-1111-4111-8111-111111111111', '66666666-6666-4666-8666-666666666604', 1000, 'cash', 'DIRECT-1', 'direct-1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2')
  $$,
  '42501',
  NULL,
  'Direct INSERT into payments is blocked for authenticated users'
);

-- ---------------------------------------------------------------------------
-- 4. admit_student + enquiry conversion tests
-- ---------------------------------------------------------------------------
-- Convert open enquiry 77777777-7777-4777-8777-777777777702 once
SELECT lives_ok(
  $$
    SELECT public.admit_student(
      '11111111-1111-4111-8111-111111111111',
      'SLC-2026-101',
      'Siddharth Jain',
      '9000000201',
      '33333333-3333-4333-8333-333333333301',
      'Parent Jain',
      '9000001201',
      public.current_institute_date('11111111-1111-4111-8111-111111111111'),
      1500000,
      public.current_institute_date('11111111-1111-4111-8111-111111111111') + 7,
      'Term 1 Fee',
      '77777777-7777-4777-8777-777777777702'
    )
  $$,
  'Open enquiry converts cleanly via admit_student'
);

-- Second conversion of same enquiry must fail
SELECT throws_ok(
  $$
    SELECT public.admit_student(
      '11111111-1111-4111-8111-111111111111',
      'SLC-2026-102',
      'Siddharth Jain Dup',
      '9000000201',
      '33333333-3333-4333-8333-333333333301',
      NULL, NULL, NULL, 0, NULL, 'Term 1 Fee',
      '77777777-7777-4777-8777-777777777702'
    )
  $$,
  '23505',
  NULL,
  'Converting an already-converted enquiry is rejected'
);

-- Converting a lost enquiry must fail
SELECT throws_ok(
  $$
    SELECT public.admit_student(
      '11111111-1111-4111-8111-111111111111',
      'SLC-2026-103',
      'Harshvardhan S',
      '9000000205',
      '33333333-3333-4333-8333-333333333304',
      NULL, NULL, NULL, 0, NULL, 'Term 1 Fee',
      '77777777-7777-4777-8777-777777777706'
    )
  $$,
  '22023',
  NULL,
  'Converting a lost enquiry is rejected'
);

-- ---------------------------------------------------------------------------
-- 5. save_attendance tests (upsert, future date, pre-enrollment date)
-- ---------------------------------------------------------------------------
SELECT lives_ok(
  $$
    SELECT public.save_attendance(
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333301',
      public.current_institute_date('11111111-1111-4111-8111-111111111111'),
      jsonb_build_array(
        jsonb_build_object('enrollment_id', '55555555-5555-4555-8555-555555555501', 'status', 'late')
      )
    )
  $$,
  'save_attendance upserts existing mark without duplicate error'
);

SELECT is(
  (
    SELECT status::text FROM public.attendance
    WHERE workspace_id = '11111111-1111-4111-8111-111111111111'
      AND enrollment_id = '55555555-5555-4555-8555-555555555501'
      AND attendance_date = public.current_institute_date('11111111-1111-4111-8111-111111111111')
  ),
  'late',
  'Repeated save_attendance updates status to late'
);

SELECT throws_ok(
  $$
    SELECT public.save_attendance(
      '11111111-1111-4111-8111-111111111111',
      '33333333-3333-4333-8333-333333333301',
      public.current_institute_date('11111111-1111-4111-8111-111111111111') + 1,
      jsonb_build_array(
        jsonb_build_object('enrollment_id', '55555555-5555-4555-8555-555555555501', 'status', 'present')
      )
    )
  $$,
  '22023',
  NULL,
  'Future attendance date is rejected'
);

-- ---------------------------------------------------------------------------
-- 6. record_payment, idempotency, overpayment, and admin-only void_payment
-- ---------------------------------------------------------------------------
-- Partial payment on o04 (15,000 fee): pay 10,000 -> 5,000 remaining
SELECT is(
  (public.record_payment(
    '11111111-1111-4111-8111-111111111111',
    '66666666-6666-4666-8666-666666666604',
    1000000,
    'upi',
    'TEST-RCPT-101',
    'test-idem-101'
  )->>'outstanding_paise')::bigint,
  500000::bigint,
  'Recording 10,000 INR on 15,000 INR obligation leaves 5,000 INR outstanding'
);

-- Idempotent replay returns same result
SELECT is(
  (public.record_payment(
    '11111111-1111-4111-8111-111111111111',
    '66666666-6666-4666-8666-666666666604',
    1000000,
    'upi',
    'TEST-RCPT-101',
    'test-idem-101'
  )->>'idempotent_replay')::boolean,
  true,
  'Idempotent replay returns idempotent_replay = true'
);

-- Idempotency conflict with different amount rejected
SELECT throws_ok(
  $$
    SELECT public.record_payment(
      '11111111-1111-4111-8111-111111111111',
      '66666666-6666-4666-8666-666666666604',
      200000,
      'upi',
      'TEST-RCPT-101-DIFF',
      'test-idem-101'
    )
  $$,
  '23505',
  NULL,
  'Different payload with same idempotency key is rejected'
);

-- Overpayment rejected
SELECT throws_ok(
  $$
    SELECT public.record_payment(
      '11111111-1111-4111-8111-111111111111',
      '66666666-6666-4666-8666-666666666604',
      600000,
      'upi',
      'TEST-RCPT-102',
      'test-idem-102'
    )
  $$,
  '22023',
  NULL,
  'Overpayment exceeding remaining balance is rejected'
);

-- Staff cannot void payment
SELECT throws_ok(
  $$
    SELECT public.void_payment(
      '11111111-1111-4111-8111-111111111111',
      '88888888-8888-4888-8888-888888888801',
      'Staff attempt'
    )
  $$,
  '42501',
  NULL,
  'Staff cannot void a payment'
);

-- Admin can void payment
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1","role":"authenticated"}', true);
SELECT lives_ok(
  $$
    SELECT public.void_payment(
      '11111111-1111-4111-8111-111111111111',
      '88888888-8888-4888-8888-888888888801',
      'Admin verified reversal'
    )
  $$,
  'Admin can void a posted payment with reason'
);

RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
