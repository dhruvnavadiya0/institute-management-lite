import Database from "better-sqlite3";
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

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata' CHECK (length(trim(timezone)) > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'staff')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  schedule_text TEXT NOT NULL DEFAULT '',
  fee_paise INTEGER NOT NULL CHECK (fee_paise >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, course_id, name),
  FOREIGN KEY (workspace_id, course_id) REFERENCES courses(workspace_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  admission_no TEXT NOT NULL CHECK (length(trim(admission_no)) > 0),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  contact TEXT NOT NULL CHECK (length(trim(contact)) > 0),
  guardian_name TEXT NULL,
  guardian_contact TEXT NULL,
  admitted_on TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, admission_no)
);

CREATE TABLE IF NOT EXISTS enquiries (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  contact TEXT NOT NULL CHECK (length(trim(contact)) > 0),
  interested_course_id TEXT NULL,
  source TEXT NOT NULL DEFAULT 'walk_in' CHECK (length(trim(source)) > 0),
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'interested', 'converted', 'lost')),
  converted_student_id TEXT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, interested_course_id) REFERENCES courses(workspace_id, id) ON DELETE SET NULL,
  FOREIGN KEY (workspace_id, converted_student_id) REFERENCES students(workspace_id, id) ON DELETE RESTRICT,
  CHECK (
    (status = 'converted' AND converted_student_id IS NOT NULL) OR
    (status <> 'converted' AND converted_student_id IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS enrollments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  joined_on TEXT NOT NULL,
  left_on TEXT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'withdrawn')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, student_id, batch_id),
  FOREIGN KEY (workspace_id, student_id) REFERENCES students(workspace_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (workspace_id, batch_id) REFERENCES batches(workspace_id, id) ON DELETE RESTRICT,
  CHECK (left_on IS NULL OR left_on >= joined_on)
);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  enrollment_id TEXT NOT NULL,
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'leave')),
  marked_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, enrollment_id, attendance_date),
  FOREIGN KEY (workspace_id, enrollment_id) REFERENCES enrollments(workspace_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS fee_obligations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  enrollment_id TEXT NOT NULL,
  label TEXT NOT NULL CHECK (length(trim(label)) > 0),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  due_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, enrollment_id, label),
  FOREIGN KEY (workspace_id, enrollment_id) REFERENCES enrollments(workspace_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  obligation_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  paid_at TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash', 'upi', 'bank_transfer', 'card', 'other')),
  reference TEXT NOT NULL CHECK (length(trim(reference)) > 0),
  idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0),
  recorded_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'voided')),
  voided_at TEXT NULL,
  voided_by TEXT NULL REFERENCES users(id),
  void_reason TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, reference),
  UNIQUE (workspace_id, idempotency_key),
  FOREIGN KEY (workspace_id, obligation_id) REFERENCES fee_obligations(workspace_id, id) ON DELETE RESTRICT,
  CHECK (
    (status = 'posted' AND voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR
    (status = 'voided' AND voided_at IS NOT NULL AND voided_by IS NOT NULL AND length(trim(void_reason)) > 0)
  )
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  entity_type TEXT NOT NULL CHECK (length(trim(entity_type)) > 0),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (length(trim(action)) > 0),
  metadata TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_students_ws_name ON students(workspace_id, full_name);
CREATE INDEX IF NOT EXISTS idx_enquiries_ws_status ON enquiries(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_enrollments_ws_batch ON enrollments(workspace_id, batch_id, status);
CREATE INDEX IF NOT EXISTS idx_attendance_ws_date ON attendance(workspace_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_obligations_ws_due ON fee_obligations(workspace_id, due_date);
CREATE INDEX IF NOT EXISTS idx_payments_ws_ob ON payments(workspace_id, obligation_id, status);
`;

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
  const d = new Date(Date.now() + daysDelta * 86400 * 1000);
  return d.toISOString();
}

function seedDatabase(db: Database.Database) {
  const existing = db.prepare("SELECT COUNT(*) AS cnt FROM workspaces").get() as {
    cnt: number;
  };
  if (existing.cnt > 0) return;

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

  const seedTx = db.transaction(() => {
    db.prepare(
      "INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)"
    ).run(adminId, "admin@summit-demo.local", hashPassword("SummitDemo2026!"), "Summit Admin");

    db.prepare(
      "INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)"
    ).run(staffId, "staff@summit-demo.local", hashPassword("SummitStaff2026!"), "Summit Staff");

    db.prepare(
      "INSERT INTO workspaces (id, name, timezone) VALUES (?, ?, ?)"
    ).run(wsId, "Summit Learning Centre", "Asia/Kolkata");

    db.prepare(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)"
    ).run(wsId, adminId, "admin");
    db.prepare(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)"
    ).run(wsId, staffId, "staff");

    const insertCourse = db.prepare(
      "INSERT INTO courses (id, workspace_id, name, description, active) VALUES (?, ?, ?, ?, 1)"
    );
    insertCourse.run(cMath, wsId, "Mathematics Foundation", "Core algebra, geometry, and problem solving for classes 9-10.");
    insertCourse.run(cPhys, wsId, "Physics Mastery", "Mechanics, optics, and electricity with numerical drills.");
    insertCourse.run(cChem, wsId, "Chemistry Core", "Physical, organic, and inorganic chemistry fundamentals.");

    const insertBatch = db.prepare(
      "INSERT INTO batches (id, workspace_id, course_id, name, schedule_text, fee_paise, active) VALUES (?, ?, ?, ?, ?, ?, 1)"
    );
    insertBatch.run(bMathA, wsId, cMath, "Mathematics Batch A", "Mon / Wed / Fri · 4:00 PM – 5:30 PM", 1500000);
    insertBatch.run(bMathB, wsId, cMath, "Mathematics Batch B", "Tue / Thu / Sat · 5:30 PM – 7:00 PM", 1500000);
    insertBatch.run(bPhys, wsId, cPhys, "Physics Evening", "Mon / Wed / Fri · 6:00 PM – 7:30 PM", 1800000);
    insertBatch.run(bChem, wsId, cChem, "Chemistry Weekend", "Sat / Sun · 10:00 AM – 12:00 PM", 1200000);

    const students = [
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

    const insertStudent = db.prepare(
      "INSERT INTO students (id, workspace_id, admission_no, full_name, contact, guardian_name, guardian_contact, admitted_on, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)"
    );
    const insertEnrollment = db.prepare(
      "INSERT INTO enrollments (id, workspace_id, student_id, batch_id, joined_on, status) VALUES (?, ?, ?, ?, ?, 'active')"
    );
    const insertObligation = db.prepare(
      "INSERT INTO fee_obligations (id, workspace_id, enrollment_id, label, amount_paise, due_date) VALUES (?, ?, ?, 'Term 1 Fee', ?, ?)"
    );

    for (const [idx, adm, name, contact, gName, gContact, admOffset, batchId, feePaise, dueOffset] of students) {
      const sId = `44444444-4444-4444-8444-4444444444${idx}`;
      const eId = `55555555-5555-4555-8555-5555555555${idx}`;
      const oId = `66666666-6666-4666-8666-6666666666${idx}`;
      const admDate = offsetIstDate(admOffset);
      insertStudent.run(sId, wsId, adm, name, contact, gName, gContact, admDate);
      insertEnrollment.run(eId, wsId, sId, batchId, admDate);
      insertObligation.run(oId, wsId, eId, feePaise, offsetIstDate(dueOffset));
    }

    const insertEnquiry = db.prepare(
      "INSERT INTO enquiries (id, workspace_id, full_name, contact, interested_course_id, source, notes, status, converted_student_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    insertEnquiry.run("77777777-7777-4777-8777-777777777701", wsId, "Rohan Verma", "9000000101", cMath, "walk_in", "Converted to Mathematics Batch A.", "converted", "44444444-4444-4444-8444-444444444401");
    insertEnquiry.run("77777777-7777-4777-8777-777777777702", wsId, "Siddharth Jain", "9000000201", cMath, "referral", "Parent asked for evening timing.", "new", null);
    insertEnquiry.run("77777777-7777-4777-8777-777777777703", wsId, "Rhea Bose", "9000000202", cPhys, "phone", "Scheduled demo class this week.", "contacted", null);
    insertEnquiry.run("77777777-7777-4777-8777-777777777704", wsId, "Kunal Tiwari", "9000000203", cChem, "website", "Interested in weekend batch.", "interested", null);
    insertEnquiry.run("77777777-7777-4777-8777-777777777705", wsId, "Zoya Khan", "9000000204", cPhys, "walk_in", "Requested fee breakdown.", "new", null);
    insertEnquiry.run("77777777-7777-4777-8777-777777777706", wsId, "Harshvardhan S", "9000000205", cChem, "phone", "Joined another centre.", "lost", null);

    const insertAtt = db.prepare(
      "INSERT INTO attendance (id, workspace_id, enrollment_id, attendance_date, status, marked_by) VALUES (?, ?, ?, ?, ?, ?)"
    );
    const attRows: [string, number, string][] = [
      ["01", -4, "present"], ["02", -4, "present"], ["03", -4, "late"], ["04", -4, "absent"],
      ["01", -2, "present"], ["02", -2, "leave"], ["03", -2, "present"], ["04", -2, "present"],
      ["05", -2, "present"], ["06", -2, "absent"], ["07", -2, "present"], ["08", -2, "late"],
      ["09", -1, "present"], ["10", -1, "absent"], ["11", -1, "present"], ["12", -1, "present"],
      ["13", -1, "present"], ["14", -1, "late"],
      ["01", 0, "present"], ["02", 0, "present"],
    ];
    for (const [eIdx, dayDelta, status] of attRows) {
      insertAtt.run(
        crypto.randomUUID(),
        wsId,
        `55555555-5555-4555-8555-5555555555${eIdx}`,
        offsetIstDate(dayDelta),
        status,
        adminId
      );
    }

    const insertPay = db.prepare(
      "INSERT INTO payments (id, workspace_id, obligation_id, amount_paise, paid_at, method, reference, idempotency_key, recorded_by, status, voided_at, voided_by, void_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    insertPay.run("88888888-8888-4888-8888-888888888801", wsId, "66666666-6666-4666-8666-666666666601", 1500000, offsetIsoTimestamp(-12), "upi", "SLC-RCPT-001", "seed-idem-001", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888802", wsId, "66666666-6666-4666-8666-666666666602", 1000000, offsetIsoTimestamp(-4), "upi", "SLC-RCPT-002", "seed-idem-002", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888803", wsId, "66666666-6666-4666-8666-666666666605", 1500000, offsetIsoTimestamp(-8), "bank_transfer", "SLC-RCPT-003", "seed-idem-003", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888804", wsId, "66666666-6666-4666-8666-666666666606", 500000, offsetIsoTimestamp(-6), "cash", "SLC-RCPT-004", "seed-idem-004", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888805", wsId, "66666666-6666-4666-8666-666666666608", 1500000, offsetIsoTimestamp(-3), "card", "SLC-RCPT-005", "seed-idem-005", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888806", wsId, "66666666-6666-4666-8666-666666666609", 1800000, offsetIsoTimestamp(-7), "upi", "SLC-RCPT-006", "seed-idem-006", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888807", wsId, "66666666-6666-4666-8666-666666666610", 1000000, offsetIsoTimestamp(-2), "upi", "SLC-RCPT-007", "seed-idem-007", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888808", wsId, "66666666-6666-4666-8666-666666666613", 1200000, offsetIsoTimestamp(-1), "cash", "SLC-RCPT-008", "seed-idem-008", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888809", wsId, "66666666-6666-4666-8666-666666666614", 600000, offsetIsoTimestamp(-1), "upi", "SLC-RCPT-009", "seed-idem-009", adminId, "posted", null, null, null);
    insertPay.run("88888888-8888-4888-8888-888888888810", wsId, "66666666-6666-4666-8666-666666666603", 1500000, offsetIsoTimestamp(-5), "cash", "SLC-RCPT-010", "seed-idem-010", adminId, "voided", offsetIsoTimestamp(-4), adminId, "Duplicate entry recorded by mistake");
  });

  seedTx();
}

let cachedDb: Database.Database | null = null;

export function getDb(): Database.Database {
  if (cachedDb) return cachedDb;

  let dbPath = process.env.SQLITE_DB_PATH?.trim();

  if (!dbPath) {
    if (process.env.VERCEL === "1" || process.env.VERCEL_ENV) {
      dbPath = path.join(os.tmpdir(), "classdesk.db");
    } else {
      dbPath = path.join(process.cwd(), "data", "classdesk.db");
    }
  }

  if (dbPath !== ":memory:") {
    try {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    } catch {
      dbPath = path.join(os.tmpdir(), "classdesk.db");
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.exec(SCHEMA_SQL);
  seedDatabase(db);
  cachedDb = db;
  return db;
}
