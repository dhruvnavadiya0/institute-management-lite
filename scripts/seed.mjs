import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectPgClient } from "./pg-connect.mjs";

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function getTodayIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function offsetIstDate(daysDelta) {
  const today = getTodayIST();
  const d = new Date(`${today}T00:00:00+05:30`);
  d.setDate(d.getDate() + daysDelta);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function offsetIsoTimestamp(daysDelta) {
  return new Date(Date.now() + daysDelta * 86400 * 1000).toISOString();
}

function buildDefaultSeed() {
  const wsId = "11111111-1111-4111-8111-111111111111";
  const adminId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const staffId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

  const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim() || "SummitDemo2026!";
  const staffPassword = process.env.SEED_STAFF_PASSWORD?.trim() || "SummitStaff2026!";

  const cMath = "22222222-2222-4222-8222-222222222201";
  const cPhys = "22222222-2222-4222-8222-222222222202";
  const cChem = "22222222-2222-4222-8222-222222222203";

  const bMathA = "33333333-3333-4333-8333-333333333301";
  const bMathB = "33333333-3333-4333-8333-333333333302";
  const bPhys = "33333333-3333-4333-8333-333333333303";
  const bChem = "33333333-3333-4333-8333-333333333304";

  const studentDefs = [
    ["01", "SLC-2026-001", "Rohan Verma", "9000000101", "Suresh Verma", "9000001101", -25, bMathA, 1500000, -10],
    ["02", "SLC-2026-002", "Ananya Iyer", "9000000102", "Karthik Iyer", "9000001102", -24, bMathA, 1500000, 10],
    ["03", "SLC-2026-003", "Kabir Mehta", "9000000103", "Neha Mehta", "9000001103", -22, bMathA, 1500000, -5],
    ["04", "SLC-2026-004", "Diya Kulkarni", "9000000104", "Prakash Kulkarni", "9000001104", -20, bMathA, 1500000, 15],
    ["05", "SLC-2026-005", "Vivaan Joshi", "9000000105", "Manish Joshi", "9000001105", -18, bMathB, 1500000, -7],
    ["06", "SLC-2026-006", "Meera Nair", "9000000106", "Rajesh Nair", "9000001106", -16, bMathB, 1500000, -3],
    ["07", "SLC-2026-007", "Aditya Rao", "9000000107", "Sunita Rao", "9000001107", -15, bMathB, 1500000, 20],
    ["08", "SLC-2026-008", "Sanya Kapoor", "9000000108", "Vikram Kapoor", "9000001108", -14, bMathB, 1500000, -2],
    ["09", "SLC-2026-009", "Ishaan Deshmukh", "9000000109", "Amol Deshmukh", "9000001109", -12, bPhys, 1800000, -6],
    ["10", "SLC-2026-010", "Tara Chatterjee", "9000000110", "Subir Chatterjee", "9000001110", -11, bPhys, 1800000, 5],
    ["11", "SLC-2026-011", "Nikhil Bansal", "9000000111", "Ritu Bansal", "9000001111", -10, bPhys, 1800000, -4],
    ["12", "SLC-2026-012", "Priya Menon", "9000000112", "Arun Menon", "9000001112", -9, bPhys, 1800000, 12],
    ["13", "SLC-2026-013", "Devansh Gupta", "9000000113", "Alok Gupta", "9000001113", -8, bChem, 1200000, -1],
    ["14", "SLC-2026-014", "Kavya Reddy", "9000000114", "Srinivas Reddy", "9000001114", -7, bChem, 1200000, 7],
    ["15", "SLC-2026-015", "Arjun Malhotra", "9000000115", "Deepak Malhotra", "9000001115", -6, bChem, 1200000, 14],
    ["16", "SLC-2026-016", "Naina Saxena", "9000000116", "Pooja Saxena", "9000001116", -5, bChem, 1200000, 18],
  ];

  const students = [];
  const enrollments = [];
  const fee_obligations = [];

  for (const [idx, adm, name, contact, gName, gContact, admOffset, batchId, feePaise, dueOffset] of studentDefs) {
    const sId = `44444444-4444-4444-8444-4444444444${idx}`;
    const eId = `55555555-5555-4555-8555-5555555555${idx}`;
    const oId = `66666666-6666-4666-8666-6666666666${idx}`;
    const admDate = offsetIstDate(admOffset);

    students.push({
      id: sId, workspace_id: wsId, admission_no: adm, full_name: name,
      contact, guardian_name: gName, guardian_contact: gContact, admitted_on: admDate, active: true,
    });
    enrollments.push({
      id: eId, workspace_id: wsId, student_id: sId, batch_id: batchId, joined_on: admDate, left_on: null, status: "active",
    });
    fee_obligations.push({
      id: oId, workspace_id: wsId, enrollment_id: eId, label: "Term 1 Fee", amount_paise: feePaise, due_date: offsetIstDate(dueOffset),
    });
  }

  const attDefs = [
    ["01", -4, "present"], ["02", -4, "present"], ["03", -4, "late"], ["04", -4, "absent"],
    ["01", -2, "present"], ["02", -2, "leave"], ["03", -2, "present"], ["04", -2, "present"],
    ["05", -2, "present"], ["06", -2, "absent"], ["07", -2, "present"], ["08", -2, "late"],
    ["09", -1, "present"], ["10", -1, "absent"], ["11", -1, "present"], ["12", -1, "present"],
    ["13", -1, "present"], ["14", -1, "late"],
    ["01", 0, "present"], ["02", 0, "present"],
  ];

  const attendance = attDefs.map(([eIdx, dayDelta, status]) => ({
    id: crypto.randomUUID(),
    workspace_id: wsId,
    enrollment_id: `55555555-5555-4555-8555-5555555555${eIdx}`,
    attendance_date: offsetIstDate(dayDelta),
    status,
    marked_by: adminId,
  }));

  const payments = [
    { id: "88888888-8888-4888-8888-888888888801", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666601", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-12), method: "upi", reference: "SLC-RCPT-001", idempotency_key: "seed-idem-001", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888802", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666602", amount_paise: 1000000, paid_at: offsetIsoTimestamp(-4), method: "upi", reference: "SLC-RCPT-002", idempotency_key: "seed-idem-002", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888803", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666605", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-8), method: "bank_transfer", reference: "SLC-RCPT-003", idempotency_key: "seed-idem-003", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888804", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666606", amount_paise: 500000, paid_at: offsetIsoTimestamp(-6), method: "cash", reference: "SLC-RCPT-004", idempotency_key: "seed-idem-004", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888805", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666608", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-3), method: "card", reference: "SLC-RCPT-005", idempotency_key: "seed-idem-005", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888806", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666609", amount_paise: 1800000, paid_at: offsetIsoTimestamp(-7), method: "upi", reference: "SLC-RCPT-006", idempotency_key: "seed-idem-006", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888807", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666610", amount_paise: 1000000, paid_at: offsetIsoTimestamp(-2), method: "upi", reference: "SLC-RCPT-007", idempotency_key: "seed-idem-007", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888808", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666613", amount_paise: 1200000, paid_at: offsetIsoTimestamp(-1), method: "cash", reference: "SLC-RCPT-008", idempotency_key: "seed-idem-008", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888809", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666614", amount_paise: 600000, paid_at: offsetIsoTimestamp(-1), method: "upi", reference: "SLC-RCPT-009", idempotency_key: "seed-idem-009", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null },
    { id: "88888888-8888-4888-8888-888888888810", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666603", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-5), method: "cash", reference: "SLC-RCPT-010", idempotency_key: "seed-idem-010", recorded_by: adminId, status: "voided", voided_at: offsetIsoTimestamp(-4), voided_by: adminId, void_reason: "Duplicate entry recorded by mistake" },
  ];

  return {
    users: [
      { id: adminId, email: "admin@summit-demo.local", password_hash: hashPassword(adminPassword), full_name: "Summit Admin" },
      { id: staffId, email: "staff@summit-demo.local", password_hash: hashPassword(staffPassword), full_name: "Summit Staff" },
    ],
    workspaces: [{ id: wsId, name: "Summit Learning Centre", timezone: "Asia/Kolkata" }],
    workspace_members: [
      { workspace_id: wsId, user_id: adminId, role: "admin" },
      { workspace_id: wsId, user_id: staffId, role: "staff" },
    ],
    courses: [
      { id: cMath, workspace_id: wsId, name: "Mathematics Foundation", description: "Core algebra, geometry, and problem solving for classes 9-10.", active: true },
      { id: cPhys, workspace_id: wsId, name: "Physics Mastery", description: "Mechanics, optics, and electricity with numerical drills.", active: true },
      { id: cChem, workspace_id: wsId, name: "Chemistry Core", description: "Physical, organic, and inorganic chemistry fundamentals.", active: true },
    ],
    batches: [
      { id: bMathA, workspace_id: wsId, course_id: cMath, name: "Mathematics Batch A", schedule_text: "Mon / Wed / Fri · 4:00 PM – 5:30 PM", fee_paise: 1500000, active: true },
      { id: bMathB, workspace_id: wsId, course_id: cMath, name: "Mathematics Batch B", schedule_text: "Tue / Thu / Sat · 5:30 PM – 7:00 PM", fee_paise: 1500000, active: true },
      { id: bPhys, workspace_id: wsId, course_id: cPhys, name: "Physics Evening", schedule_text: "Mon / Wed / Fri · 6:00 PM – 7:30 PM", fee_paise: 1800000, active: true },
      { id: bChem, workspace_id: wsId, course_id: cChem, name: "Chemistry Weekend", schedule_text: "Sat / Sun · 10:00 AM – 12:00 PM", fee_paise: 1200000, active: true },
    ],
    students,
    enquiries: [
      { id: "77777777-7777-4777-8777-777777777701", workspace_id: wsId, full_name: "Rohan Verma", contact: "9000000101", interested_course_id: cMath, source: "walk_in", notes: "Converted to Mathematics Batch A.", status: "converted", converted_student_id: "44444444-4444-4444-8444-444444444401" },
      { id: "77777777-7777-4777-8777-777777777702", workspace_id: wsId, full_name: "Siddharth Jain", contact: "9000000201", interested_course_id: cMath, source: "referral", notes: "Parent asked for evening timing.", status: "new", converted_student_id: null },
      { id: "77777777-7777-4777-8777-777777777703", workspace_id: wsId, full_name: "Rhea Bose", contact: "9000000202", interested_course_id: cPhys, source: "phone", notes: "Scheduled demo class this week.", status: "contacted", converted_student_id: null },
      { id: "77777777-7777-4777-8777-777777777704", workspace_id: wsId, full_name: "Kunal Tiwari", contact: "9000000203", interested_course_id: cChem, source: "website", notes: "Interested in weekend batch.", status: "interested", converted_student_id: null },
      { id: "77777777-7777-4777-8777-777777777705", workspace_id: wsId, full_name: "Zoya Khan", contact: "9000000204", interested_course_id: cPhys, source: "walk_in", notes: "Requested fee breakdown.", status: "new", converted_student_id: null },
      { id: "77777777-7777-4777-8777-777777777706", workspace_id: wsId, full_name: "Harshvardhan S", contact: "9000000205", interested_course_id: cChem, source: "phone", notes: "Joined another centre.", status: "lost", converted_student_id: null },
    ],
    enrollments,
    attendance,
    fee_obligations,
    payments,
  };
}

async function main() {
  const candidates = [
    process.env.DATABASE_URL_UNPOOLED?.trim(),
    process.env.DATABASE_URL?.trim(),
  ].filter(Boolean);

  if (candidates.length === 0) {
    console.error("ERROR: Set DATABASE_URL_UNPOOLED or DATABASE_URL.");
    process.exit(1);
  }

  const jsonPath = path.join(process.cwd(), "data", "classdesk.json");
  let data;
  if (fs.existsSync(jsonPath)) {
    console.log(`[seed] Importing existing records from ${jsonPath}...`);
    data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  } else {
    console.log("[seed] Using default Summit Learning Centre seed dataset...");
    data = buildDefaultSeed();
  }

  const client = await connectPgClient(candidates);
  try {
    await client.query("BEGIN");

    for (const u of data.users ?? []) {
      await client.query(
        `INSERT INTO public.users (id, email, password_hash, full_name)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.password_hash, u.full_name ?? ""]
      );
    }

    for (const w of data.workspaces ?? []) {
      await client.query(
        `INSERT INTO public.workspaces (id, name, timezone)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [w.id, w.name, w.timezone ?? "Asia/Kolkata"]
      );
    }

    for (const wm of data.workspace_members ?? []) {
      await client.query(
        `INSERT INTO public.workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, $3::public.workspace_role)
         ON CONFLICT (workspace_id, user_id) DO NOTHING`,
        [wm.workspace_id, wm.user_id, wm.role]
      );
    }

    for (const c of data.courses ?? []) {
      await client.query(
        `INSERT INTO public.courses (id, workspace_id, name, description, active)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.workspace_id, c.name, c.description ?? "", c.active ?? true]
      );
    }

    for (const b of data.batches ?? []) {
      await client.query(
        `INSERT INTO public.batches (id, workspace_id, course_id, name, schedule_text, fee_paise, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [b.id, b.workspace_id, b.course_id, b.name, b.schedule_text ?? "", b.fee_paise, b.active ?? true]
      );
    }

    for (const s of data.students ?? []) {
      await client.query(
        `INSERT INTO public.students (id, workspace_id, admission_no, full_name, contact, guardian_name, guardian_contact, admitted_on, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [s.id, s.workspace_id, s.admission_no, s.full_name, s.contact, s.guardian_name ?? null, s.guardian_contact ?? null, s.admitted_on, s.active ?? true]
      );
    }

    for (const eq of data.enquiries ?? []) {
      await client.query(
        `INSERT INTO public.enquiries (id, workspace_id, full_name, contact, interested_course_id, source, notes, status, converted_student_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::public.enquiry_status, $9)
         ON CONFLICT (id) DO NOTHING`,
        [eq.id, eq.workspace_id, eq.full_name, eq.contact, eq.interested_course_id ?? null, eq.source ?? "walk_in", eq.notes ?? "", eq.status ?? "new", eq.converted_student_id ?? null]
      );
    }

    for (const e of data.enrollments ?? []) {
      await client.query(
        `INSERT INTO public.enrollments (id, workspace_id, student_id, batch_id, joined_on, left_on, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::public.enrollment_status)
         ON CONFLICT (id) DO NOTHING`,
        [e.id, e.workspace_id, e.student_id, e.batch_id, e.joined_on, e.left_on ?? null, e.status ?? "active"]
      );
    }

    for (const a of data.attendance ?? []) {
      await client.query(
        `INSERT INTO public.attendance (id, workspace_id, enrollment_id, attendance_date, status, marked_by)
         VALUES ($1, $2, $3, $4, $5::public.attendance_status, $6)
         ON CONFLICT (workspace_id, enrollment_id, attendance_date) DO NOTHING`,
        [a.id, a.workspace_id, a.enrollment_id, a.attendance_date, a.status, a.marked_by]
      );
    }

    for (const fo of data.fee_obligations ?? []) {
      await client.query(
        `INSERT INTO public.fee_obligations (id, workspace_id, enrollment_id, label, amount_paise, due_date)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [fo.id, fo.workspace_id, fo.enrollment_id, fo.label, fo.amount_paise, fo.due_date]
      );
    }

    for (const p of data.payments ?? []) {
      await client.query(
        `INSERT INTO public.payments (id, workspace_id, obligation_id, amount_paise, paid_at, method, reference, idempotency_key, recorded_by, status, voided_at, voided_by, void_reason)
         VALUES ($1, $2, $3, $4, $5, $6::public.payment_method, $7, $8, $9, $10::public.payment_status, $11, $12, $13)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.workspace_id, p.obligation_id, p.amount_paise, p.paid_at, p.method, p.reference, p.idempotency_key, p.recorded_by, p.status ?? "posted", p.voided_at ?? null, p.voided_by ?? null, p.void_reason ?? null]
      );
    }

    await client.query("COMMIT");
    console.log("[seed] Idempotent seed/migration completed successfully.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[seed] Failed:", err);
  process.exit(1);
});
