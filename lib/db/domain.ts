import crypto from "node:crypto";
import { DbError, getStore, mutateStore } from "@/lib/db/store";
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
  filters?: {
    studentId?: string;
    enrollmentIds?: string[];
    onlyOutstanding?: boolean;
  }
): FeeBalanceRow[] {
  const db = getStore();
  const today = getTodayIST();
  const enrMap = new Map(
    db.enrollments
      .filter((e) => e.workspace_id === workspaceId)
      .map((e) => [e.id, e])
  );

  const paidByObligation = new Map<string, number>();
  for (const p of db.payments) {
    if (p.workspace_id === workspaceId && p.status === "posted") {
      paidByObligation.set(
        p.obligation_id,
        (paidByObligation.get(p.obligation_id) ?? 0) + p.amount_paise
      );
    }
  }

  let rows: FeeBalanceRow[] = [];
  for (const fo of db.fee_obligations) {
    if (fo.workspace_id !== workspaceId) continue;
    const enr = enrMap.get(fo.enrollment_id);
    if (!enr) continue;
    if (filters?.studentId && enr.student_id !== filters.studentId) continue;
    if (
      filters?.enrollmentIds &&
      filters.enrollmentIds.length > 0 &&
      !filters.enrollmentIds.includes(fo.enrollment_id)
    ) {
      continue;
    }

    const postedPaid = paidByObligation.get(fo.id) ?? 0;
    const derived = deriveFeeStatus(fo.amount_paise, postedPaid);
    rows.push({
      obligation_id: fo.id,
      workspace_id: fo.workspace_id,
      enrollment_id: fo.enrollment_id,
      student_id: enr.student_id,
      batch_id: enr.batch_id,
      label: fo.label,
      due_date: fo.due_date,
      amount_paise: fo.amount_paise,
      posted_paid_paise: postedPaid,
      outstanding_paise: derived.outstandingPaise,
      payment_status: derived.status,
      overdue: derived.outstandingPaise > 0 && fo.due_date < today,
    });
  }

  rows.sort((a, b) => a.due_date.localeCompare(b.due_date));

  if (filters?.onlyOutstanding) {
    rows = rows.filter((r) => r.outstanding_paise > 0);
  }
  return rows;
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
  if (input.feePaise < 0) {
    throw new DbError("Fee amount must be non-negative", "22023");
  }

  const today = getTodayIST();
  const admittedOn = input.admittedOn || today;
  const dueDate = input.dueDate || admittedOn;
  const now = new Date().toISOString();

  return mutateStore((db) => {
    const batch = db.batches.find(
      (b) => b.workspace_id === input.workspaceId && b.id === input.batchId
    );
    if (!batch) throw new DbError("Batch not found in workspace", "23503");
    if (!batch.active) {
      throw new DbError("Cannot admit student into an inactive batch", "22023");
    }

    if (input.enquiryId) {
      const enq = db.enquiries.find(
        (e) => e.workspace_id === input.workspaceId && e.id === input.enquiryId
      );
      if (!enq) throw new DbError("Enquiry not found in workspace", "23503");
      if (enq.status === "converted") {
        throw new DbError("Enquiry has already been converted", "23505");
      }
      if (enq.status === "lost") {
        throw new DbError("Lost enquiry cannot be converted directly", "22023");
      }
    }

    const admNo = input.admissionNo.trim();
    const dupAdm = db.students.some(
      (s) =>
        s.workspace_id === input.workspaceId &&
        s.admission_no.toLowerCase() === admNo.toLowerCase()
    );
    if (dupAdm) {
      throw new DbError("Admission number already exists in workspace", "23505");
    }

    const studentId = crypto.randomUUID();
    const enrollmentId = crypto.randomUUID();
    let obligationId: string | null = null;

    db.students.push({
      id: studentId,
      workspace_id: input.workspaceId,
      admission_no: admNo,
      full_name: input.fullName.trim(),
      contact: input.contact.trim(),
      guardian_name: input.guardianName?.trim() || null,
      guardian_contact: input.guardianContact?.trim() || null,
      admitted_on: admittedOn,
      active: true,
      created_at: now,
      updated_at: now,
    });

    db.enrollments.push({
      id: enrollmentId,
      workspace_id: input.workspaceId,
      student_id: studentId,
      batch_id: input.batchId,
      joined_on: admittedOn,
      left_on: null,
      status: "active",
      created_at: now,
      updated_at: now,
    });

    if (input.feePaise > 0) {
      obligationId = crypto.randomUUID();
      db.fee_obligations.push({
        id: obligationId,
        workspace_id: input.workspaceId,
        enrollment_id: enrollmentId,
        label: input.feeLabel.trim() || "Course Fee",
        amount_paise: input.feePaise,
        due_date: dueDate,
        created_at: now,
        updated_at: now,
      });
    }

    if (input.enquiryId) {
      const enq = db.enquiries.find(
        (e) => e.workspace_id === input.workspaceId && e.id === input.enquiryId
      )!;
      enq.status = "converted";
      enq.converted_student_id = studentId;
      enq.updated_at = now;

      db.audit_events.push({
        id: crypto.randomUUID(),
        workspace_id: input.workspaceId,
        actor_user_id: input.actorUserId,
        entity_type: "enquiry",
        entity_id: input.enquiryId,
        action: "enquiry.converted",
        metadata: { student_id: studentId, batch_id: input.batchId },
        occurred_at: now,
      });
    }

    db.audit_events.push({
      id: crypto.randomUUID(),
      workspace_id: input.workspaceId,
      actor_user_id: input.actorUserId,
      entity_type: "student",
      entity_id: studentId,
      action: "student.admitted",
      metadata: {
        enrollment_id: enrollmentId,
        batch_id: input.batchId,
        obligation_id: obligationId,
        fee_paise: input.feePaise,
      },
      occurred_at: now,
    });

    return {
      student_id: studentId,
      enrollment_id: enrollmentId,
      obligation_id: obligationId,
      enquiry_id: input.enquiryId ?? null,
    };
  });
}

export function saveAttendanceTx(input: {
  workspaceId: string;
  actorUserId: string;
  batchId: string;
  attendanceDate: string;
  records: {
    enrollmentId: string;
    status: "present" | "absent" | "late" | "leave";
  }[];
}) {
  const today = getTodayIST();
  if (input.attendanceDate > today) {
    throw new DbError(
      `Cannot mark attendance for a future date (${input.attendanceDate} > ${today})`,
      "22023"
    );
  }

  const now = new Date().toISOString();

  return mutateStore((db) => {
    const batch = db.batches.find(
      (b) => b.workspace_id === input.workspaceId && b.id === input.batchId
    );
    if (!batch) throw new DbError("Batch not found in workspace", "23503");

    let savedCount = 0;
    for (const rec of input.records) {
      const enr = db.enrollments.find(
        (e) =>
          e.workspace_id === input.workspaceId &&
          e.id === rec.enrollmentId &&
          e.batch_id === input.batchId &&
          e.joined_on <= input.attendanceDate &&
          (e.left_on === null || e.left_on >= input.attendanceDate) &&
          (e.status === "active" || e.left_on !== null)
      );

      if (!enr) {
        throw new DbError(
          `Enrollment ${rec.enrollmentId} is not eligible for batch on ${input.attendanceDate}`,
          "22023"
        );
      }

      const existing = db.attendance.find(
        (a) =>
          a.workspace_id === input.workspaceId &&
          a.enrollment_id === rec.enrollmentId &&
          a.attendance_date === input.attendanceDate
      );

      if (existing) {
        existing.status = rec.status;
        existing.marked_by = input.actorUserId;
        existing.updated_at = now;
      } else {
        db.attendance.push({
          id: crypto.randomUUID(),
          workspace_id: input.workspaceId,
          enrollment_id: rec.enrollmentId,
          attendance_date: input.attendanceDate,
          status: rec.status,
          marked_by: input.actorUserId,
          created_at: now,
          updated_at: now,
        });
      }
      savedCount++;
    }

    db.audit_events.push({
      id: crypto.randomUUID(),
      workspace_id: input.workspaceId,
      actor_user_id: input.actorUserId,
      entity_type: "batch",
      entity_id: input.batchId,
      action: "attendance.saved",
      metadata: {
        attendance_date: input.attendanceDate,
        saved_count: savedCount,
      },
      occurred_at: now,
    });

    return {
      saved_count: savedCount,
      attendance_date: input.attendanceDate,
      batch_id: input.batchId,
    };
  });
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
  if (input.amountPaise <= 0) {
    throw new DbError("Payment amount must be positive", "22023");
  }

  const now = new Date().toISOString();

  return mutateStore((db) => {
    const obligation = db.fee_obligations.find(
      (o) => o.workspace_id === input.workspaceId && o.id === input.obligationId
    );
    if (!obligation) {
      throw new DbError("Fee obligation not found in workspace", "23503");
    }

    const postedTotal = db.payments
      .filter(
        (p) =>
          p.workspace_id === input.workspaceId &&
          p.obligation_id === input.obligationId &&
          p.status === "posted"
      )
      .reduce((acc, p) => acc + p.amount_paise, 0);

    const idemKey = input.idempotencyKey.trim();
    const existing = db.payments.find(
      (p) =>
        p.workspace_id === input.workspaceId && p.idempotency_key === idemKey
    );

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
          outstanding_paise: Math.max(obligation.amount_paise - postedTotal, 0),
          idempotent_replay: true,
        };
      }
      throw new DbError(
        "Idempotency key already used with different payment payload",
        "23505"
      );
    }

    const remaining = obligation.amount_paise - postedTotal;
    if (input.amountPaise > remaining) {
      throw new DbError(
        `Overpayment rejected: payment ${input.amountPaise} exceeds remaining balance ${remaining}`,
        "22023"
      );
    }

    const ref = input.reference.trim();
    const dupRef = db.payments.some(
      (p) =>
        p.workspace_id === input.workspaceId &&
        p.reference.toLowerCase() === ref.toLowerCase()
    );
    if (dupRef) {
      throw new DbError("Payment reference already exists", "23505");
    }

    const paymentId = crypto.randomUUID();
    db.payments.push({
      id: paymentId,
      workspace_id: input.workspaceId,
      obligation_id: input.obligationId,
      amount_paise: input.amountPaise,
      paid_at: now,
      method: input.method,
      reference: ref,
      idempotency_key: idemKey,
      recorded_by: input.actorUserId,
      status: "posted",
      voided_at: null,
      voided_by: null,
      void_reason: null,
      created_at: now,
      updated_at: now,
    });

    db.audit_events.push({
      id: crypto.randomUUID(),
      workspace_id: input.workspaceId,
      actor_user_id: input.actorUserId,
      entity_type: "payment",
      entity_id: paymentId,
      action: "payment.recorded",
      metadata: {
        obligation_id: input.obligationId,
        amount_paise: input.amountPaise,
        method: input.method,
        reference: ref,
      },
      occurred_at: now,
    });

    return {
      payment_id: paymentId,
      reference: ref,
      amount_paise: input.amountPaise,
      obligation_id: input.obligationId,
      outstanding_paise: remaining - input.amountPaise,
      idempotent_replay: false,
    };
  });
}

export function voidPaymentTx(input: {
  workspaceId: string;
  actorUserId: string;
  paymentId: string;
  reason: string;
}) {
  const reason = input.reason.trim();
  if (!reason) throw new DbError("Void reason is required", "22023");

  const now = new Date().toISOString();

  return mutateStore((db) => {
    const payment = db.payments.find(
      (p) => p.workspace_id === input.workspaceId && p.id === input.paymentId
    );
    if (!payment) throw new DbError("Payment not found in workspace", "23503");
    if (payment.status === "voided") {
      throw new DbError("Payment is already voided", "22023");
    }

    payment.status = "voided";
    payment.voided_at = now;
    payment.voided_by = input.actorUserId;
    payment.void_reason = reason;
    payment.updated_at = now;

    db.audit_events.push({
      id: crypto.randomUUID(),
      workspace_id: input.workspaceId,
      actor_user_id: input.actorUserId,
      entity_type: "payment",
      entity_id: input.paymentId,
      action: "payment.voided",
      metadata: {
        obligation_id: payment.obligation_id,
        amount_paise: payment.amount_paise,
        reason,
      },
      occurred_at: now,
    });

    return {
      payment_id: input.paymentId,
      status: "voided",
      voided_at: now,
    };
  });
}

export function getDashboardMetricsQuery(workspaceId: string) {
  const db = getStore();
  const today = getTodayIST();
  const monthStart = getMonthStartIST();

  const ws = db.workspaces.find((w) => w.id === workspaceId);
  const activeStudentIds = new Set(
    db.students
      .filter((s) => s.workspace_id === workspaceId && s.active)
      .map((s) => s.id)
  );

  const activeEnrolledStudents = new Set<string>();
  let eligibleToday = 0;

  for (const e of db.enrollments) {
    if (
      e.workspace_id === workspaceId &&
      e.status === "active" &&
      activeStudentIds.has(e.student_id)
    ) {
      activeEnrolledStudents.add(e.student_id);
      if (e.joined_on <= today && (e.left_on === null || e.left_on >= today)) {
        eligibleToday++;
      }
    }
  }

  const balances = listFeeBalances(workspaceId);
  let outstandingPaise = 0;
  let overduePaise = 0;
  for (const b of balances) {
    outstandingPaise += b.outstanding_paise;
    if (b.overdue) overduePaise += b.outstanding_paise;
  }

  let collectionsMonthPaise = 0;
  for (const p of db.payments) {
    if (p.workspace_id === workspaceId && p.status === "posted") {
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
  }

  const unresolvedEnquiriesCount = db.enquiries.filter(
    (eq) =>
      eq.workspace_id === workspaceId &&
      (eq.status === "new" ||
        eq.status === "contacted" ||
        eq.status === "interested")
  ).length;

  const counts = { present: 0, absent: 0, late: 0, leave: 0 };
  for (const a of db.attendance) {
    if (a.workspace_id === workspaceId && a.attendance_date === today) {
      counts[a.status]++;
    }
  }
  const markedTotal = counts.present + counts.absent + counts.late + counts.leave;

  return {
    institute_date: today,
    timezone: ws?.timezone ?? "Asia/Kolkata",
    active_students_count: activeEnrolledStudents.size,
    outstanding_fees_paise: outstandingPaise,
    overdue_fees_paise: overduePaise,
    collections_this_month_paise: collectionsMonthPaise,
    unresolved_enquiries_count: unresolvedEnquiriesCount,
    today_attendance: {
      eligible_total: eligibleToday,
      ...counts,
      marked_total: markedTotal,
      unmarked: Math.max(eligibleToday - markedTotal, 0),
    },
  };
}
