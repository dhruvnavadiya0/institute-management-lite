import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getTodayIST } from "@/lib/utils";

export class DbError extends Error {
  constructor(
    message: string,
    public readonly code: "23505" | "23503" | "22023" | "42501"
  ) {
    super(message);
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  created_at: string;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceMemberRecord {
  workspace_id: string;
  user_id: string;
  role: "admin" | "staff";
  created_at: string;
}

export interface CourseRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BatchRecord {
  id: string;
  workspace_id: string;
  course_id: string;
  name: string;
  schedule_text: string;
  fee_paise: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentRecord {
  id: string;
  workspace_id: string;
  admission_no: string;
  full_name: string;
  contact: string;
  guardian_name: string | null;
  guardian_contact: string | null;
  admitted_on: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EnquiryRecord {
  id: string;
  workspace_id: string;
  full_name: string;
  contact: string;
  interested_course_id: string | null;
  source: string;
  notes: string;
  status: "new" | "contacted" | "interested" | "converted" | "lost";
  converted_student_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnrollmentRecord {
  id: string;
  workspace_id: string;
  student_id: string;
  batch_id: string;
  joined_on: string;
  left_on: string | null;
  status: "active" | "completed" | "withdrawn";
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  workspace_id: string;
  enrollment_id: string;
  attendance_date: string;
  status: "present" | "absent" | "late" | "leave";
  marked_by: string;
  created_at: string;
  updated_at: string;
}

export interface FeeObligationRecord {
  id: string;
  workspace_id: string;
  enrollment_id: string;
  label: string;
  amount_paise: number;
  due_date: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentRecord {
  id: string;
  workspace_id: string;
  obligation_id: string;
  amount_paise: number;
  paid_at: string;
  method: "cash" | "upi" | "bank_transfer" | "card" | "other";
  reference: string;
  idempotency_key: string;
  recorded_by: string;
  status: "posted" | "voided";
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditEventRecord {
  id: string;
  workspace_id: string;
  actor_user_id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  metadata: Record<string, unknown>;
  occurred_at: string;
}

export interface StoreData {
  users: UserRecord[];
  workspaces: WorkspaceRecord[];
  workspace_members: WorkspaceMemberRecord[];
  courses: CourseRecord[];
  batches: BatchRecord[];
  students: StudentRecord[];
  enquiries: EnquiryRecord[];
  enrollments: EnrollmentRecord[];
  attendance: AttendanceRecord[];
  fee_obligations: FeeObligationRecord[];
  payments: PaymentRecord[];
  audit_events: AuditEventRecord[];
}

function offsetIstDate(daysDelta: number): string {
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

function offsetIsoTimestamp(daysDelta: number): string {
  return new Date(Date.now() + daysDelta * 86400 * 1000).toISOString();
}

function createSeedStore(): StoreData {
  const now = new Date().toISOString();
  const wsId = "11111111-1111-4111-8111-111111111111";
  const adminId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const staffId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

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
  ] as const;

  const students: StudentRecord[] = [];
  const enrollments: EnrollmentRecord[] = [];
  const fee_obligations: FeeObligationRecord[] = [];

  for (const [idx, adm, name, contact, gName, gContact, admOffset, batchId, feePaise, dueOffset] of studentDefs) {
    const sId = `44444444-4444-4444-8444-4444444444${idx}`;
    const eId = `55555555-5555-4555-8555-5555555555${idx}`;
    const oId = `66666666-6666-4666-8666-6666666666${idx}`;
    const admDate = offsetIstDate(admOffset);

    students.push({
      id: sId,
      workspace_id: wsId,
      admission_no: adm,
      full_name: name,
      contact,
      guardian_name: gName,
      guardian_contact: gContact,
      admitted_on: admDate,
      active: true,
      created_at: now,
      updated_at: now,
    });

    enrollments.push({
      id: eId,
      workspace_id: wsId,
      student_id: sId,
      batch_id: batchId,
      joined_on: admDate,
      left_on: null,
      status: "active",
      created_at: now,
      updated_at: now,
    });

    fee_obligations.push({
      id: oId,
      workspace_id: wsId,
      enrollment_id: eId,
      label: "Term 1 Fee",
      amount_paise: feePaise,
      due_date: offsetIstDate(dueOffset),
      created_at: now,
      updated_at: now,
    });
  }

  const attDefs: [string, number, "present" | "absent" | "late" | "leave"][] = [
    ["01", -4, "present"], ["02", -4, "present"], ["03", -4, "late"], ["04", -4, "absent"],
    ["01", -2, "present"], ["02", -2, "leave"], ["03", -2, "present"], ["04", -2, "present"],
    ["05", -2, "present"], ["06", -2, "absent"], ["07", -2, "present"], ["08", -2, "late"],
    ["09", -1, "present"], ["10", -1, "absent"], ["11", -1, "present"], ["12", -1, "present"],
    ["13", -1, "present"], ["14", -1, "late"],
    ["01", 0, "present"], ["02", 0, "present"],
  ];

  const attendance: AttendanceRecord[] = attDefs.map(([eIdx, dayDelta, status]) => ({
    id: crypto.randomUUID(),
    workspace_id: wsId,
    enrollment_id: `55555555-5555-4555-8555-5555555555${eIdx}`,
    attendance_date: offsetIstDate(dayDelta),
    status,
    marked_by: adminId,
    created_at: now,
    updated_at: now,
  }));

  const payments: PaymentRecord[] = [
    { id: "88888888-8888-4888-8888-888888888801", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666601", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-12), method: "upi", reference: "SLC-RCPT-001", idempotency_key: "seed-idem-001", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888802", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666602", amount_paise: 1000000, paid_at: offsetIsoTimestamp(-4), method: "upi", reference: "SLC-RCPT-002", idempotency_key: "seed-idem-002", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888803", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666605", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-8), method: "bank_transfer", reference: "SLC-RCPT-003", idempotency_key: "seed-idem-003", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888804", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666606", amount_paise: 500000, paid_at: offsetIsoTimestamp(-6), method: "cash", reference: "SLC-RCPT-004", idempotency_key: "seed-idem-004", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888805", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666608", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-3), method: "card", reference: "SLC-RCPT-005", idempotency_key: "seed-idem-005", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888806", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666609", amount_paise: 1800000, paid_at: offsetIsoTimestamp(-7), method: "upi", reference: "SLC-RCPT-006", idempotency_key: "seed-idem-006", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888807", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666610", amount_paise: 1000000, paid_at: offsetIsoTimestamp(-2), method: "upi", reference: "SLC-RCPT-007", idempotency_key: "seed-idem-007", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888808", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666613", amount_paise: 1200000, paid_at: offsetIsoTimestamp(-1), method: "cash", reference: "SLC-RCPT-008", idempotency_key: "seed-idem-008", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888809", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666614", amount_paise: 600000, paid_at: offsetIsoTimestamp(-1), method: "upi", reference: "SLC-RCPT-009", idempotency_key: "seed-idem-009", recorded_by: adminId, status: "posted", voided_at: null, voided_by: null, void_reason: null, created_at: now, updated_at: now },
    { id: "88888888-8888-4888-8888-888888888810", workspace_id: wsId, obligation_id: "66666666-6666-4666-8666-666666666603", amount_paise: 1500000, paid_at: offsetIsoTimestamp(-5), method: "cash", reference: "SLC-RCPT-010", idempotency_key: "seed-idem-010", recorded_by: adminId, status: "voided", voided_at: offsetIsoTimestamp(-4), voided_by: adminId, void_reason: "Duplicate entry recorded by mistake", created_at: now, updated_at: now },
  ];

  return {
    users: [
      { id: adminId, email: "admin@summit-demo.local", password_hash: hashPassword("SummitDemo2026!"), full_name: "Summit Admin", created_at: now },
      { id: staffId, email: "staff@summit-demo.local", password_hash: hashPassword("SummitStaff2026!"), full_name: "Summit Staff", created_at: now },
    ],
    workspaces: [
      { id: wsId, name: "Summit Learning Centre", timezone: "Asia/Kolkata", created_at: now, updated_at: now },
    ],
    workspace_members: [
      { workspace_id: wsId, user_id: adminId, role: "admin", created_at: now },
      { workspace_id: wsId, user_id: staffId, role: "staff", created_at: now },
    ],
    courses: [
      { id: cMath, workspace_id: wsId, name: "Mathematics Foundation", description: "Core algebra, geometry, and problem solving for classes 9-10.", active: true, created_at: now, updated_at: now },
      { id: cPhys, workspace_id: wsId, name: "Physics Mastery", description: "Mechanics, optics, and electricity with numerical drills.", active: true, created_at: now, updated_at: now },
      { id: cChem, workspace_id: wsId, name: "Chemistry Core", description: "Physical, organic, and inorganic chemistry fundamentals.", active: true, created_at: now, updated_at: now },
    ],
    batches: [
      { id: bMathA, workspace_id: wsId, course_id: cMath, name: "Mathematics Batch A", schedule_text: "Mon / Wed / Fri · 4:00 PM – 5:30 PM", fee_paise: 1500000, active: true, created_at: now, updated_at: now },
      { id: bMathB, workspace_id: wsId, course_id: cMath, name: "Mathematics Batch B", schedule_text: "Tue / Thu / Sat · 5:30 PM – 7:00 PM", fee_paise: 1500000, active: true, created_at: now, updated_at: now },
      { id: bPhys, workspace_id: wsId, course_id: cPhys, name: "Physics Evening", schedule_text: "Mon / Wed / Fri · 6:00 PM – 7:30 PM", fee_paise: 1800000, active: true, created_at: now, updated_at: now },
      { id: bChem, workspace_id: wsId, course_id: cChem, name: "Chemistry Weekend", schedule_text: "Sat / Sun · 10:00 AM – 12:00 PM", fee_paise: 1200000, active: true, created_at: now, updated_at: now },
    ],
    students,
    enquiries: [
      { id: "77777777-7777-4777-8777-777777777701", workspace_id: wsId, full_name: "Rohan Verma", contact: "9000000101", interested_course_id: cMath, source: "walk_in", notes: "Converted to Mathematics Batch A.", status: "converted", converted_student_id: "44444444-4444-4444-8444-444444444401", created_at: now, updated_at: now },
      { id: "77777777-7777-4777-8777-777777777702", workspace_id: wsId, full_name: "Siddharth Jain", contact: "9000000201", interested_course_id: cMath, source: "referral", notes: "Parent asked for evening timing.", status: "new", converted_student_id: null, created_at: now, updated_at: now },
      { id: "77777777-7777-4777-8777-777777777703", workspace_id: wsId, full_name: "Rhea Bose", contact: "9000000202", interested_course_id: cPhys, source: "phone", notes: "Scheduled demo class this week.", status: "contacted", converted_student_id: null, created_at: now, updated_at: now },
      { id: "77777777-7777-4777-8777-777777777704", workspace_id: wsId, full_name: "Kunal Tiwari", contact: "9000000203", interested_course_id: cChem, source: "website", notes: "Interested in weekend batch.", status: "interested", converted_student_id: null, created_at: now, updated_at: now },
      { id: "77777777-7777-4777-8777-777777777705", workspace_id: wsId, full_name: "Zoya Khan", contact: "9000000204", interested_course_id: cPhys, source: "walk_in", notes: "Requested fee breakdown.", status: "new", converted_student_id: null, created_at: now, updated_at: now },
      { id: "77777777-7777-4777-8777-777777777706", workspace_id: wsId, full_name: "Harshvardhan S", contact: "9000000205", interested_course_id: cChem, source: "phone", notes: "Joined another centre.", status: "lost", converted_student_id: null, created_at: now, updated_at: now },
    ],
    enrollments,
    attendance,
    fee_obligations,
    payments,
    audit_events: [],
  };
}

function resolveStorePath(): string {
  const custom = process.env.STORE_PATH?.trim();
  if (custom) return custom;
  if (process.env.VERCEL === "1" || process.env.VERCEL_ENV) {
    return path.join(os.tmpdir(), "classdesk.json");
  }
  return path.join(process.cwd(), "data", "classdesk.json");
}

const globalStore = globalThis as unknown as {
  __classdeskStore?: StoreData;
};

function persistStore(data: StoreData) {
  let target = resolveStorePath();
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(data), "utf8");
  } catch {
    target = path.join(os.tmpdir(), "classdesk.json");
    try {
      fs.writeFileSync(target, JSON.stringify(data), "utf8");
    } catch {
      // In-memory store remains active even if disk persistence is unavailable
    }
  }
}

export function getStore(): StoreData {
  if (globalStore.__classdeskStore) {
    return globalStore.__classdeskStore;
  }

  const target = resolveStorePath();
  try {
    if (fs.existsSync(target)) {
      const raw = fs.readFileSync(target, "utf8");
      const parsed = JSON.parse(raw) as StoreData;
      if (parsed && Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0) {
        globalStore.__classdeskStore = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall through to seed
  }

  const seeded = createSeedStore();
  globalStore.__classdeskStore = seeded;
  persistStore(seeded);
  return seeded;
}

export function mutateStore<T>(fn: (db: StoreData) => T): T {
  const db = getStore();
  const snapshot = JSON.stringify(db);
  try {
    const result = fn(db);
    persistStore(db);
    return result;
  } catch (err) {
    globalStore.__classdeskStore = JSON.parse(snapshot) as StoreData;
    throw err;
  }
}
