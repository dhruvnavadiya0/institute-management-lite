import crypto from "node:crypto";
import { DbError, getDb } from "@/lib/db/sqlite";
import { deriveFeeStatus } from "@/lib/domain/metrics";
import { getMonthStartIST, getTodayIST } from "@/lib/utils";

export interface FeeBalanceRow {
  obligation_id: string;
  workspace_id: string;
  enrollment_id: string;
  student_id: string;
  batch_id: string;
  label: string;
  due_date: string;
  amount_paise: number;
  posted_paid_paise: number;
  outstanding_paise: number;
  payment_status: "paid" | "partial" | "unpaid";
  overdue: boolean;
}

export function listFeeBalances(
  workspaceId: string,
  filters?: { studentId?: string; enrollmentIds?: string[]; onlyOutstanding?: boolean }
): FeeBalanceRow[] {
  const db = getDb();
  const today = getTodayIST();

  let sql = `
    SELECT
      fo.id AS obligation_id,
      fo.workspace_id,
      fo.enrollment_id,
      e.student_id,
      e.batch_id,
      fo.label,
      fo.due_date,
      fo.amount_paise,
      COALESCE(SUM(CASE WHEN p.status = 'posted' THEN p.amount_paise ELSE 0 END), 0) AS posted_paid_paise
    FROM fee_obligations fo
    JOIN enrollments e
      ON e.workspace_id = fo.workspace_id
     AND e.id = fo.enrollment_id
    LEFT JOIN payments p
      ON p.workspace_id = fo.workspace_id
     AND p.obligation_id = fo.id
    WHERE fo.workspace_id = ?
  `;
  const params: unknown[] = [workspaceId];

  if (filters?.studentId) {
    sql += " AND e.student_id = ?";
    params.push(filters.studentId);
  }
  if (filters?.enrollmentIds && filters.enrollmentIds.length > 0) {
    sql += ` AND fo.enrollment_id IN (${filters.enrollmentIds.map(() => "?").join(",")})`;
    params.push(...filters.enrollmentIds);
  }

  sql += " GROUP BY fo.id ORDER BY fo.due_date ASC";

  const rows = db.prepare(sql).all(...params) as {
    obligation_id: string;
    workspace_id: string;
    enrollment_id: string;
    student_id: string;
    batch_id: string;
    label: string;
    due_date: string;
    amount_paise: number;
    posted_paid_paise: number;
  }[];

  const mapped: FeeBalanceRow[] = rows.map((r) => {
    const derived = deriveFeeStatus(r.amount_paise, r.posted_paid_paise);
    return {
      ...r,
      outstanding_paise: derived.outstandingPaise,
      payment_status: derived.status,
      overdue: derived.outstandingPaise > 0 && r.due_date < today,
    };
  });

  if (filters?.onlyOutstanding) {
    return mapped.filter((m) => m.outstanding_paise > 0);
  }
  return mapped;
}

export function admitStudentTx(input: {
  workspaceId: string;
  actorUserId: string;
  admissionNo: string;
  fullName: string;
  contact: string;
  batchId: string;
  guardianName?: string | null;
  guardianContact?: string | null;
  admittedOn?: string;
  feePaise: number;
  dueDate?: string;
  feeLabel: string;
  enquiryId?: string;
}) {
  const db = getDb();
  if (input.feePaise < 0) {
    throw new DbError("Fee amount must be non-negative", "22023");
  }

  const today = getTodayIST();
  const admittedOn = input.admittedOn || today;
  const dueDate = input.dueDate || admittedOn;

  const tx = db.transaction(() => {
    const batch = db
      .prepare("SELECT id, active FROM batches WHERE workspace_id = ? AND id = ?")
      .get(input.workspaceId, input.batchId) as { id: string; active: number } | undefined;

    if (!batch) throw new DbError("Batch not found in workspace", "23503");
    if (!batch.active) throw new DbError("Cannot admit student into an inactive batch", "22023");

    if (input.enquiryId) {
      const enq = db
        .prepare("SELECT id, status FROM enquiries WHERE workspace_id = ? AND id = ?")
        .get(input.workspaceId, input.enquiryId) as { id: string; status: string } | undefined;

      if (!enq) throw new DbError("Enquiry not found in workspace", "23503");
      if (enq.status === "converted") {
        throw new DbError("Enquiry has already been converted", "23505");
      }
      if (enq.status === "lost") {
        throw new DbError("Lost enquiry cannot be converted directly", "22023");
      }
    }

    const studentId = crypto.randomUUID();
    const enrollmentId = crypto.randomUUID();
    let obligationId: string | null = null;

    try {
      db.prepare(
        `INSERT INTO students (id, workspace_id, admission_no, full_name, contact, guardian_name, guardian_contact, admitted_on, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(
        studentId,
        input.workspaceId,
        input.admissionNo.trim(),
        input.fullName.trim(),
        input.contact.trim(),
        input.guardianName?.trim() || null,
        input.guardianContact?.trim() || null,
        admittedOn
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes("UNIQUE")) {
        throw new DbError("Admission number already exists in workspace", "23505");
      }
      throw err;
    }

    db.prepare(
      `INSERT INTO enrollments (id, workspace_id, student_id, batch_id, joined_on, status)
       VALUES (?, ?, ?, ?, ?, 'active')`
    ).run(enrollmentId, input.workspaceId, studentId, input.batchId, admittedOn);

    if (input.feePaise > 0) {
      obligationId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO fee_obligations (id, workspace_id, enrollment_id, label, amount_paise, due_date)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        obligationId,
        input.workspaceId,
        enrollmentId,
        input.feeLabel.trim() || "Course Fee",
        input.feePaise,
        dueDate
      );
    }

    if (input.enquiryId) {
      db.prepare(
        `UPDATE enquiries
         SET status = 'converted', converted_student_id = ?, updated_at = datetime('now')
         WHERE workspace_id = ? AND id = ?`
      ).run(studentId, input.workspaceId, input.enquiryId);

      db.prepare(
        `INSERT INTO audit_events (id, workspace_id, actor_user_id, entity_type, entity_id, action, metadata)
         VALUES (?, ?, ?, 'enquiry', ?, 'enquiry.converted', ?)`
      ).run(
        crypto.randomUUID(),
        input.workspaceId,
        input.actorUserId,
        input.enquiryId,
        JSON.stringify({ student_id: studentId, batch_id: input.batchId })
      );
    }

    db.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, entity_type, entity_id, action, metadata)
       VALUES (?, ?, ?, 'student', ?, 'student.admitted', ?)`
    ).run(
      crypto.randomUUID(),
      input.workspaceId,
      input.actorUserId,
      studentId,
      JSON.stringify({
        enrollment_id: enrollmentId,
        batch_id: input.batchId,
        obligation_id: obligationId,
        fee_paise: input.feePaise,
      })
    );

    return {
      student_id: studentId,
      enrollment_id: enrollmentId,
      obligation_id: obligationId,
      enquiry_id: input.enquiryId ?? null,
    };
  });

  return tx();
}

export function saveAttendanceTx(input: {
  workspaceId: string;
  actorUserId: string;
  batchId: string;
  attendanceDate: string;
  records: { enrollmentId: string; status: "present" | "absent" | "late" | "leave" }[];
}) {
  const db = getDb();
  const today = getTodayIST();
  if (input.attendanceDate > today) {
    throw new DbError(
      `Cannot mark attendance for a future date (${input.attendanceDate} > ${today})`,
      "22023"
    );
  }

  const tx = db.transaction(() => {
    const batch = db
      .prepare("SELECT id FROM batches WHERE workspace_id = ? AND id = ?")
      .get(input.workspaceId, input.batchId);
    if (!batch) throw new DbError("Batch not found in workspace", "23503");

    const checkEligible = db.prepare(
      `SELECT 1 FROM enrollments
       WHERE workspace_id = ? AND id = ? AND batch_id = ?
         AND joined_on <= ?
         AND (left_on IS NULL OR left_on >= ?)
         AND (status = 'active' OR left_on IS NOT NULL)`
    );

    const upsert = db.prepare(
      `INSERT INTO attendance (id, workspace_id, enrollment_id, attendance_date, status, marked_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (workspace_id, enrollment_id, attendance_date)
       DO UPDATE SET status = excluded.status, marked_by = excluded.marked_by, updated_at = datetime('now')`
    );

    let savedCount = 0;
    for (const rec of input.records) {
      const ok = checkEligible.get(
        input.workspaceId,
        rec.enrollmentId,
        input.batchId,
        input.attendanceDate,
        input.attendanceDate
      );
      if (!ok) {
        throw new DbError(
          `Enrollment ${rec.enrollmentId} is not eligible for batch on ${input.attendanceDate}`,
          "22023"
        );
      }
      upsert.run(
        crypto.randomUUID(),
        input.workspaceId,
        rec.enrollmentId,
        input.attendanceDate,
        rec.status,
        input.actorUserId
      );
      savedCount++;
    }

    db.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, entity_type, entity_id, action, metadata)
       VALUES (?, ?, ?, 'batch', ?, 'attendance.saved', ?)`
    ).run(
      crypto.randomUUID(),
      input.workspaceId,
      input.actorUserId,
      input.batchId,
      JSON.stringify({ attendance_date: input.attendanceDate, saved_count: savedCount })
    );

    return {
      saved_count: savedCount,
      attendance_date: input.attendanceDate,
      batch_id: input.batchId,
    };
  });

  return tx();
}

export function recordPaymentTx(input: {
  workspaceId: string;
  actorUserId: string;
  obligationId: string;
  amountPaise: number;
  method: "cash" | "upi" | "bank_transfer" | "card" | "other";
  reference: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  if (input.amountPaise <= 0) {
    throw new DbError("Payment amount must be positive", "22023");
  }

  const tx = db.transaction(() => {
    const obligation = db
      .prepare("SELECT id, amount_paise FROM fee_obligations WHERE workspace_id = ? AND id = ?")
      .get(input.workspaceId, input.obligationId) as
      | { id: string; amount_paise: number }
      | undefined;

    if (!obligation) {
      throw new DbError("Fee obligation not found in workspace", "23503");
    }

    const existing = db
      .prepare(
        "SELECT id, obligation_id, amount_paise, method, reference FROM payments WHERE workspace_id = ? AND idempotency_key = ?"
      )
      .get(input.workspaceId, input.idempotencyKey.trim()) as
      | {
          id: string;
          obligation_id: string;
          amount_paise: number;
          method: string;
          reference: string;
        }
      | undefined;

    const sumRow = db
      .prepare(
        "SELECT COALESCE(SUM(amount_paise), 0) AS total FROM payments WHERE workspace_id = ? AND obligation_id = ? AND status = 'posted'"
      )
      .get(input.workspaceId, input.obligationId) as { total: number };

    if (existing) {
      if (
        existing.obligation_id === input.obligationId &&
        existing.amount_paise === input.amountPaise &&
        existing.method === input.method
      ) {
        return {
          payment_id: existing.id,
          reference: existing.reference,
          amount_paise: existing.amount_paise,
          obligation_id: existing.obligation_id,
          outstanding_paise: Math.max(obligation.amount_paise - sumRow.total, 0),
          idempotent_replay: true,
        };
      }
      throw new DbError(
        "Idempotency key already used with different payment payload",
        "23505"
      );
    }

    const remaining = obligation.amount_paise - sumRow.total;
    if (input.amountPaise > remaining) {
      throw new DbError(
        `Overpayment rejected: payment ${input.amountPaise} exceeds remaining balance ${remaining}`,
        "22023"
      );
    }

    const paymentId = crypto.randomUUID();
    const ref = input.reference.trim();
    try {
      db.prepare(
        `INSERT INTO payments (id, workspace_id, obligation_id, amount_paise, paid_at, method, reference, idempotency_key, recorded_by, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'posted')`
      ).run(
        paymentId,
        input.workspaceId,
        input.obligationId,
        input.amountPaise,
        new Date().toISOString(),
        input.method,
        ref,
        input.idempotencyKey.trim(),
        input.actorUserId
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes("UNIQUE")) {
        throw new DbError("Payment reference already exists", "23505");
      }
      throw err;
    }

    db.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, entity_type, entity_id, action, metadata)
       VALUES (?, ?, ?, 'payment', ?, 'payment.recorded', ?)`
    ).run(
      crypto.randomUUID(),
      input.workspaceId,
      input.actorUserId,
      paymentId,
      JSON.stringify({
        obligation_id: input.obligationId,
        amount_paise: input.amountPaise,
        method: input.method,
        reference: ref,
      })
    );

    return {
      payment_id: paymentId,
      reference: ref,
      amount_paise: input.amountPaise,
      obligation_id: input.obligationId,
      outstanding_paise: remaining - input.amountPaise,
      idempotent_replay: false,
    };
  });

  return tx();
}

export function voidPaymentTx(input: {
  workspaceId: string;
  actorUserId: string;
  paymentId: string;
  reason: string;
}) {
  const db = getDb();
  const reason = input.reason.trim();
  if (!reason) {
    throw new DbError("Void reason is required", "22023");
  }

  const tx = db.transaction(() => {
    const payment = db
      .prepare("SELECT id, obligation_id, amount_paise, status FROM payments WHERE workspace_id = ? AND id = ?")
      .get(input.workspaceId, input.paymentId) as
      | { id: string; obligation_id: string; amount_paise: number; status: string }
      | undefined;

    if (!payment) {
      throw new DbError("Payment not found in workspace", "23503");
    }
    if (payment.status === "voided") {
      throw new DbError("Payment is already voided", "22023");
    }

    const voidedAt = new Date().toISOString();
    db.prepare(
      `UPDATE payments
       SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ?, updated_at = datetime('now')
       WHERE workspace_id = ? AND id = ?`
    ).run(voidedAt, input.actorUserId, reason, input.workspaceId, input.paymentId);

    db.prepare(
      `INSERT INTO audit_events (id, workspace_id, actor_user_id, entity_type, entity_id, action, metadata)
       VALUES (?, ?, ?, 'payment', ?, 'payment.voided', ?)`
    ).run(
      crypto.randomUUID(),
      input.workspaceId,
      input.actorUserId,
      input.paymentId,
      JSON.stringify({
        obligation_id: payment.obligation_id,
        amount_paise: payment.amount_paise,
        reason,
      })
    );

    return {
      payment_id: input.paymentId,
      status: "voided",
      voided_at: voidedAt,
    };
  });

  return tx();
}

export function getDashboardMetricsQuery(workspaceId: string) {
  const db = getDb();
  const today = getTodayIST();
  const monthStart = getMonthStartIST();

  const ws = db
    .prepare("SELECT timezone FROM workspaces WHERE id = ?")
    .get(workspaceId) as { timezone: string } | undefined;

  const activeStudents = db
    .prepare(
      `SELECT COUNT(DISTINCT e.student_id) AS cnt
       FROM enrollments e
       JOIN students s ON s.workspace_id = e.workspace_id AND s.id = e.student_id
       WHERE e.workspace_id = ? AND e.status = 'active' AND s.active = 1`
    )
    .get(workspaceId) as { cnt: number };

  const balances = listFeeBalances(workspaceId);
  let outstandingPaise = 0;
  let overduePaise = 0;
  for (const b of balances) {
    outstandingPaise += b.outstanding_paise;
    if (b.overdue) overduePaise += b.outstanding_paise;
  }

  const postedPayments = db
    .prepare("SELECT amount_paise, paid_at FROM payments WHERE workspace_id = ? AND status = 'posted'")
    .all(workspaceId) as { amount_paise: number; paid_at: string }[];

  let collectionsMonthPaise = 0;
  for (const p of postedPayments) {
    const istDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(p.paid_at));
    if (istDate >= monthStart && istDate <= today) {
      collectionsMonthPaise += p.amount_paise;
    }
  }

  const unresolvedEnquiries = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM enquiries WHERE workspace_id = ? AND status IN ('new', 'contacted', 'interested')"
    )
    .get(workspaceId) as { cnt: number };

  const eligibleToday = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM enrollments e
       JOIN students s ON s.workspace_id = e.workspace_id AND s.id = e.student_id
       WHERE e.workspace_id = ? AND e.status = 'active' AND s.active = 1
         AND e.joined_on <= ? AND (e.left_on IS NULL OR e.left_on >= ?)`
    )
    .get(workspaceId, today, today) as { cnt: number };

  const todayMarks = db
    .prepare(
      "SELECT status, COUNT(*) AS cnt FROM attendance WHERE workspace_id = ? AND attendance_date = ? GROUP BY status"
    )
    .all(workspaceId, today) as { status: string; cnt: number }[];

  const counts = { present: 0, absent: 0, late: 0, leave: 0 };
  for (const row of todayMarks) {
    if (row.status in counts) {
      counts[row.status as keyof typeof counts] = row.cnt;
    }
  }
  const markedTotal = counts.present + counts.absent + counts.late + counts.leave;

  return {
    institute_date: today,
    timezone: ws?.timezone ?? "Asia/Kolkata",
    active_students_count: activeStudents.cnt,
    outstanding_fees_paise: outstandingPaise,
    overdue_fees_paise: overduePaise,
    collections_this_month_paise: collectionsMonthPaise,
    unresolved_enquiries_count: unresolvedEnquiries.cnt,
    today_attendance: {
      eligible_total: eligibleToday.cnt,
      ...counts,
      marked_total: markedTotal,
      unmarked: Math.max(eligibleToday.cnt - markedTotal, 0),
    },
  };
}
