-- Phase 1: Deterministic fictional seed dataset for local/test environments ONLY
-- Institute: Summit Learning Centre (all names/contacts are fictional demo placeholders)
-- Note: No hardcoded login passwords are stored here. See docs/DB_CONTRACT.md for auth bootstrap.

DO $$
DECLARE
  v_ws_id uuid := '11111111-1111-4111-8111-111111111111';
  v_seed_actor uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;

  -- Courses
  v_c_math uuid := '22222222-2222-4222-8222-222222222201';
  v_c_phys uuid := '22222222-2222-4222-8222-222222222202';
  v_c_chem uuid := '22222222-2222-4222-8222-222222222203';

  -- Batches
  v_b_math_a uuid := '33333333-3333-4333-8333-333333333301';
  v_b_math_b uuid := '33333333-3333-4333-8333-333333333302';
  v_b_phys   uuid := '33333333-3333-4333-8333-333333333303';
  v_b_chem   uuid := '33333333-3333-4333-8333-333333333304';

  -- Students (16)
  v_s01 uuid := '44444444-4444-4444-8444-444444444401';
  v_s02 uuid := '44444444-4444-4444-8444-444444444402';
  v_s03 uuid := '44444444-4444-4444-8444-444444444403';
  v_s04 uuid := '44444444-4444-4444-8444-444444444404';
  v_s05 uuid := '44444444-4444-4444-8444-444444444405';
  v_s06 uuid := '44444444-4444-4444-8444-444444444406';
  v_s07 uuid := '44444444-4444-4444-8444-444444444407';
  v_s08 uuid := '44444444-4444-4444-8444-444444444408';
  v_s09 uuid := '44444444-4444-4444-8444-444444444409';
  v_s10 uuid := '44444444-4444-4444-8444-444444444410';
  v_s11 uuid := '44444444-4444-4444-8444-444444444411';
  v_s12 uuid := '44444444-4444-4444-8444-444444444412';
  v_s13 uuid := '44444444-4444-4444-8444-444444444413';
  v_s14 uuid := '44444444-4444-4444-8444-444444444414';
  v_s15 uuid := '44444444-4444-4444-8444-444444444415';
  v_s16 uuid := '44444444-4444-4444-8444-444444444416';

  -- Enrollments (16)
  v_e01 uuid := '55555555-5555-4555-8555-555555555501';
  v_e02 uuid := '55555555-5555-4555-8555-555555555502';
  v_e03 uuid := '55555555-5555-4555-8555-555555555503';
  v_e04 uuid := '55555555-5555-4555-8555-555555555504';
  v_e05 uuid := '55555555-5555-4555-8555-555555555505';
  v_e06 uuid := '55555555-5555-4555-8555-555555555506';
  v_e07 uuid := '55555555-5555-4555-8555-555555555507';
  v_e08 uuid := '55555555-5555-4555-8555-555555555508';
  v_e09 uuid := '55555555-5555-4555-8555-555555555509';
  v_e10 uuid := '55555555-5555-4555-8555-555555555510';
  v_e11 uuid := '55555555-5555-4555-8555-555555555511';
  v_e12 uuid := '55555555-5555-4555-8555-555555555512';
  v_e13 uuid := '55555555-5555-4555-8555-555555555513';
  v_e14 uuid := '55555555-5555-4555-8555-555555555514';
  v_e15 uuid := '55555555-5555-4555-8555-555555555515';
  v_e16 uuid := '55555555-5555-4555-8555-555555555516';

  -- Fee obligations (16)
  v_o01 uuid := '66666666-6666-4666-8666-666666666601';
  v_o02 uuid := '66666666-6666-4666-8666-666666666602';
  v_o03 uuid := '66666666-6666-4666-8666-666666666603';
  v_o04 uuid := '66666666-6666-4666-8666-666666666604';
  v_o05 uuid := '66666666-6666-4666-8666-666666666605';
  v_o06 uuid := '66666666-6666-4666-8666-666666666606';
  v_o07 uuid := '66666666-6666-4666-8666-666666666607';
  v_o08 uuid := '66666666-6666-4666-8666-666666666608';
  v_o09 uuid := '66666666-6666-4666-8666-666666666609';
  v_o10 uuid := '66666666-6666-4666-8666-666666666610';
  v_o11 uuid := '66666666-6666-4666-8666-666666666611';
  v_o12 uuid := '66666666-6666-4666-8666-666666666612';
  v_o13 uuid := '66666666-6666-4666-8666-666666666613';
  v_o14 uuid := '66666666-6666-4666-8666-666666666614';
  v_o15 uuid := '66666666-6666-4666-8666-666666666615';
  v_o16 uuid := '66666666-6666-4666-8666-666666666616';
BEGIN
  -- 1. Non-login system actor for seed FK integrity (no password, not usable for auth)
  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  VALUES (
    v_seed_actor,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'seed-system@summit-demo.invalid',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"name":"Seed System"}'::jsonb,
    now(),
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  -- 2. Workspace
  INSERT INTO public.workspaces (id, name, timezone)
  VALUES (v_ws_id, 'Summit Learning Centre', 'Asia/Kolkata')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_ws_id, v_seed_actor, 'admin')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  -- 3. Courses (3)
  INSERT INTO public.courses (id, workspace_id, name, description, active) VALUES
    (v_c_math, v_ws_id, 'Mathematics Foundation', 'Core algebra, geometry, and problem solving for classes 9-10.', true),
    (v_c_phys, v_ws_id, 'Physics Mastery', 'Mechanics, optics, and electricity with numerical drills.', true),
    (v_c_chem, v_ws_id, 'Chemistry Core', 'Physical, organic, and inorganic chemistry fundamentals.', true)
  ON CONFLICT (id) DO NOTHING;

  -- 4. Batches (4)
  INSERT INTO public.batches (id, workspace_id, course_id, name, schedule_text, fee_paise, active) VALUES
    (v_b_math_a, v_ws_id, v_c_math, 'Mathematics Batch A', 'Mon / Wed / Fri · 4:00 PM – 5:30 PM', 1500000, true),
    (v_b_math_b, v_ws_id, v_c_math, 'Mathematics Batch B', 'Tue / Thu / Sat · 5:30 PM – 7:00 PM', 1500000, true),
    (v_b_phys,   v_ws_id, v_c_phys, 'Physics Evening',     'Mon / Wed / Fri · 6:00 PM – 7:30 PM', 1800000, true),
    (v_b_chem,   v_ws_id, v_c_chem, 'Chemistry Weekend',   'Sat / Sun · 10:00 AM – 12:00 PM',   1200000, true)
  ON CONFLICT (id) DO NOTHING;

  -- 5. Students (16 fictional students)
  INSERT INTO public.students (id, workspace_id, admission_no, full_name, contact, guardian_name, guardian_contact, admitted_on, active) VALUES
    (v_s01, v_ws_id, 'SLC-2026-001', 'Rohan Verma',      '9000000101', 'Suresh Verma',     '9000001101', v_today - 25, true),
    (v_s02, v_ws_id, 'SLC-2026-002', 'Ananya Iyer',      '9000000102', 'Karthik Iyer',     '9000001102', v_today - 24, true),
    (v_s03, v_ws_id, 'SLC-2026-003', 'Kabir Mehta',      '9000000103', 'Neha Mehta',       '9000001103', v_today - 22, true),
    (v_s04, v_ws_id, 'SLC-2026-004', 'Diya Kulkarni',    '9000000104', 'Prakash Kulkarni', '9000001104', v_today - 20, true),
    (v_s05, v_ws_id, 'SLC-2026-005', 'Vivaan Joshi',     '9000000105', 'Manish Joshi',     '9000001105', v_today - 18, true),
    (v_s06, v_ws_id, 'SLC-2026-006', 'Meera Nair',       '9000000106', 'Rajesh Nair',      '9000001106', v_today - 16, true),
    (v_s07, v_ws_id, 'SLC-2026-007', 'Aditya Rao',       '9000000107', 'Sunita Rao',       '9000001107', v_today - 15, true),
    (v_s08, v_ws_id, 'SLC-2026-008', 'Sanya Kapoor',     '9000000108', 'Vikram Kapoor',    '9000001108', v_today - 14, true),
    (v_s09, v_ws_id, 'SLC-2026-009', 'Ishaan Deshmukh',  '9000000109', 'amol Deshmukh',    '9000001109', v_today - 12, true),
    (v_s10, v_ws_id, 'SLC-2026-010', 'Tara Chatterjee',  '9000000110', 'Subir Chatterjee', '9000001110', v_today - 11, true),
    (v_s11, v_ws_id, 'SLC-2026-011', 'Nikhil Bansal',    '9000000111', 'Ritu Bansal',      '9000001111', v_today - 10, true),
    (v_s12, v_ws_id, 'SLC-2026-012', 'Priya Menon',      '9000000112', 'Arun Menon',       '9000001112', v_today - 9,  true),
    (v_s13, v_ws_id, 'SLC-2026-013', 'Devansh Gupta',    '9000000113', 'Alok Gupta',       '9000001113', v_today - 8,  true),
    (v_s14, v_ws_id, 'SLC-2026-014', 'Kavya Reddy',      '9000000114', 'Srinivas Reddy',   '9000001114', v_today - 7,  true),
    (v_s15, v_ws_id, 'SLC-2026-015', 'Arjun Malhotra',   '9000000115', 'Deepak Malhotra',  '9000001115', v_today - 6,  true),
    (v_s16, v_ws_id, 'SLC-2026-016', 'Naina Saxena',     '9000000116', 'Pooja Saxena',     '9000001116', v_today - 5,  true)
  ON CONFLICT (id) DO NOTHING;

  -- 6. Enquiries (6 across all statuses)
  INSERT INTO public.enquiries (id, workspace_id, full_name, contact, interested_course_id, source, notes, status, converted_student_id) VALUES
    ('77777777-7777-4777-8777-777777777701', v_ws_id, 'Rohan Verma',    '9000000101', v_c_math, 'walk_in',  'Converted to Mathematics Batch A.', 'converted', v_s01),
    ('77777777-7777-4777-8777-777777777702', v_ws_id, 'Siddharth Jain', '9000000201', v_c_math, 'referral', 'Parent asked for evening timing.',   'new',       NULL),
    ('77777777-7777-4777-8777-777777777703', v_ws_id, 'Rhea Bose',      '9000000202', v_c_phys, 'phone',    'Scheduled demo class this week.',    'contacted', NULL),
    ('77777777-7777-4777-8777-777777777704', v_ws_id, 'Kunal Tiwari',   '9000000203', v_c_chem, 'website',  'Interested in weekend batch.',       'interested',NULL),
    ('77777777-7777-4777-8777-777777777705', v_ws_id, 'Zoya Khan',      '9000000204', v_c_phys, 'walk_in',  'Requested fee breakdown.',           'new',       NULL),
    ('77777777-7777-4777-8777-777777777706', v_ws_id, 'Harshvardhan S', '9000000205', v_c_chem, 'phone',    'Joined another centre.',             'lost',      NULL)
  ON CONFLICT (id) DO NOTHING;

  -- 7. Enrollments (16 across 4 batches)
  INSERT INTO public.enrollments (id, workspace_id, student_id, batch_id, joined_on, status) VALUES
    (v_e01, v_ws_id, v_s01, v_b_math_a, v_today - 25, 'active'),
    (v_e02, v_ws_id, v_s02, v_b_math_a, v_today - 24, 'active'),
    (v_e03, v_ws_id, v_s03, v_b_math_a, v_today - 22, 'active'),
    (v_e04, v_ws_id, v_s04, v_b_math_a, v_today - 20, 'active'),
    (v_e05, v_ws_id, v_s05, v_b_math_b, v_today - 18, 'active'),
    (v_e06, v_ws_id, v_s06, v_b_math_b, v_today - 16, 'active'),
    (v_e07, v_ws_id, v_s07, v_b_math_b, v_today - 15, 'active'),
    (v_e08, v_ws_id, v_s08, v_b_math_b, v_today - 14, 'active'),
    (v_e09, v_ws_id, v_s09, v_b_phys,   v_today - 12, 'active'),
    (v_e10, v_ws_id, v_s10, v_b_phys,   v_today - 11, 'active'),
    (v_e11, v_ws_id, v_s11, v_b_phys,   v_today - 10, 'active'),
    (v_e12, v_ws_id, v_s12, v_b_phys,   v_today - 9,  'active'),
    (v_e13, v_ws_id, v_s13, v_b_chem,   v_today - 8,  'active'),
    (v_e14, v_ws_id, v_s14, v_b_chem,   v_today - 7,  'active'),
    (v_e15, v_ws_id, v_s15, v_b_chem,   v_today - 6,  'active'),
    (v_e16, v_ws_id, v_s16, v_b_chem,   v_today - 5,  'active')
  ON CONFLICT (id) DO NOTHING;

  -- 8. Attendance (past week: present, absent, late, leave, and some unmarked today)
  INSERT INTO public.attendance (workspace_id, enrollment_id, attendance_date, status, marked_by) VALUES
    -- Day -4 (all 4 in Math A)
    (v_ws_id, v_e01, v_today - 4, 'present', v_seed_actor),
    (v_ws_id, v_e02, v_today - 4, 'present', v_seed_actor),
    (v_ws_id, v_e03, v_today - 4, 'late',    v_seed_actor),
    (v_ws_id, v_e04, v_today - 4, 'absent',  v_seed_actor),
    -- Day -2 (Math A & Math B)
    (v_ws_id, v_e01, v_today - 2, 'present', v_seed_actor),
    (v_ws_id, v_e02, v_today - 2, 'leave',   v_seed_actor),
    (v_ws_id, v_e03, v_today - 2, 'present', v_seed_actor),
    (v_ws_id, v_e04, v_today - 2, 'present', v_seed_actor),
    (v_ws_id, v_e05, v_today - 2, 'present', v_seed_actor),
    (v_ws_id, v_e06, v_today - 2, 'absent',  v_seed_actor),
    (v_ws_id, v_e07, v_today - 2, 'present', v_seed_actor),
    (v_ws_id, v_e08, v_today - 2, 'late',    v_seed_actor),
    -- Day -1 (Physics & Chemistry)
    (v_ws_id, v_e09, v_today - 1, 'present', v_seed_actor),
    (v_ws_id, v_e10, v_today - 1, 'absent',  v_seed_actor),
    (v_ws_id, v_e11, v_today - 1, 'present', v_seed_actor),
    (v_ws_id, v_e12, v_today - 1, 'present', v_seed_actor),
    (v_ws_id, v_e13, v_today - 1, 'present', v_seed_actor),
    (v_ws_id, v_e14, v_today - 1, 'late',    v_seed_actor),
    -- Today (partial marking: 2 marked in Math A, rest unmarked)
    (v_ws_id, v_e01, v_today,     'present', v_seed_actor),
    (v_ws_id, v_e02, v_today,     'present', v_seed_actor)
  ON CONFLICT (workspace_id, enrollment_id, attendance_date) DO NOTHING;

  -- 9. Fee obligations (unpaid, partial, paid, overdue)
  INSERT INTO public.fee_obligations (id, workspace_id, enrollment_id, label, amount_paise, due_date) VALUES
    (v_o01, v_ws_id, v_e01, 'Term 1 Fee', 1500000, v_today - 10), -- paid
    (v_o02, v_ws_id, v_e02, 'Term 1 Fee', 1500000, v_today + 10), -- partial (10,000 paid, 5,000 due)
    (v_o03, v_ws_id, v_e03, 'Term 1 Fee', 1500000, v_today - 5),  -- overdue unpaid
    (v_o04, v_ws_id, v_e04, 'Term 1 Fee', 1500000, v_today + 15), -- unpaid future
    (v_o05, v_ws_id, v_e05, 'Term 1 Fee', 1500000, v_today - 7),  -- paid
    (v_o06, v_ws_id, v_e06, 'Term 1 Fee', 1500000, v_today - 3),  -- overdue partial (5,000 paid, 10,000 due)
    (v_o07, v_ws_id, v_e07, 'Term 1 Fee', 1500000, v_today + 20), -- unpaid
    (v_o08, v_ws_id, v_e08, 'Term 1 Fee', 1500000, v_today - 2),  -- paid
    (v_o09, v_ws_id, v_e09, 'Term 1 Fee', 1800000, v_today - 6),  -- paid
    (v_o10, v_ws_id, v_e10, 'Term 1 Fee', 1800000, v_today + 5),  -- partial (10,000 paid, 8,000 due)
    (v_o11, v_ws_id, v_e11, 'Term 1 Fee', 1800000, v_today - 4),  -- overdue unpaid
    (v_o12, v_ws_id, v_e12, 'Term 1 Fee', 1800000, v_today + 12), -- unpaid
    (v_o13, v_ws_id, v_e13, 'Term 1 Fee', 1200000, v_today - 1),  -- paid
    (v_o14, v_ws_id, v_e14, 'Term 1 Fee', 1200000, v_today + 7),  -- partial (6,000 paid, 6,000 due)
    (v_o15, v_ws_id, v_e15, 'Term 1 Fee', 1200000, v_today + 14), -- unpaid
    (v_o16, v_ws_id, v_e16, 'Term 1 Fee', 1200000, v_today + 18)  -- unpaid
  ON CONFLICT (id) DO NOTHING;

  -- 10. Payments (posted + 1 voided example; amounts reconcile exactly)
  INSERT INTO public.payments (
    id, workspace_id, obligation_id, amount_paise, paid_at, method, reference, idempotency_key, recorded_by, status,
    voided_at, voided_by, void_reason
  ) VALUES
    ('88888888-8888-4888-8888-888888888801', v_ws_id, v_o01, 1500000, now() - interval '12 days', 'upi',           'SLC-RCPT-001', 'seed-idem-001', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888802', v_ws_id, v_o02, 1000000, now() - interval '4 days',  'upi',           'SLC-RCPT-002', 'seed-idem-002', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888803', v_ws_id, v_o05, 1500000, now() - interval '8 days',  'bank_transfer', 'SLC-RCPT-003', 'seed-idem-003', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888804', v_ws_id, v_o06,  500000, now() - interval '6 days',  'cash',          'SLC-RCPT-004', 'seed-idem-004', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888805', v_ws_id, v_o08, 1500000, now() - interval '3 days',  'card',          'SLC-RCPT-005', 'seed-idem-005', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888806', v_ws_id, v_o09, 1800000, now() - interval '7 days',  'upi',           'SLC-RCPT-006', 'seed-idem-006', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888807', v_ws_id, v_o10, 1000000, now() - interval '2 days',  'upi',           'SLC-RCPT-007', 'seed-idem-007', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888808', v_ws_id, v_o13, 1200000, now() - interval '1 day',   'cash',          'SLC-RCPT-008', 'seed-idem-008', v_seed_actor, 'posted', NULL, NULL, NULL),
    ('88888888-8888-4888-8888-888888888809', v_ws_id, v_o14,  600000, now() - interval '1 day',   'upi',           'SLC-RCPT-009', 'seed-idem-009', v_seed_actor, 'posted', NULL, NULL, NULL),
    -- Voided entry (must be excluded from posted_paid_paise and collections)
    ('88888888-8888-4888-8888-888888888810', v_ws_id, v_o03, 1500000, now() - interval '5 days',  'cash',          'SLC-RCPT-010', 'seed-idem-010', v_seed_actor, 'voided', now() - interval '4 days', v_seed_actor, 'Duplicate entry recorded by mistake')
  ON CONFLICT (id) DO NOTHING;
END $$;
