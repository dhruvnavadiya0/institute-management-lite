import { query } from "@/lib/db/pool";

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

export async function listFeeBalances(
  workspaceId: string,
  filters?: {
    studentId?: string;
    enrollmentIds?: string[];
    onlyOutstanding?: boolean;
  }
): Promise<FeeBalanceRow[]> {
  let sql = `
    SELECT
      obligation_id,
      workspace_id,
      enrollment_id,
      student_id,
      batch_id,
      label,
      due_date::text AS due_date,
      amount_paise::bigint AS amount_paise,
      posted_paid_paise::bigint AS posted_paid_paise,
      outstanding_paise::bigint AS outstanding_paise,
      payment_status,
      overdue
    FROM public.v_fee_balances
    WHERE workspace_id = $1
  `;
  const params: unknown[] = [workspaceId];

  if (filters?.studentId) {
    params.push(filters.studentId);
    sql += ` AND student_id = $${params.length}`;
  }
  if (filters?.enrollmentIds && filters.enrollmentIds.length > 0) {
    params.push(filters.enrollmentIds);
    sql += ` AND enrollment_id = ANY($${params.length}::uuid[])`;
  }
  if (filters?.onlyOutstanding) {
    sql += " AND outstanding_paise > 0";
  }

  sql += " ORDER BY due_date ASC";

  const { rows } = await query<{
    obligation_id: string;
    workspace_id: string;
    enrollment_id: string;
    student_id: string;
    batch_id: string;
    label: string;
    due_date: string;
    amount_paise: string | number;
    posted_paid_paise: string | number;
    outstanding_paise: string | number;
    payment_status: "paid" | "partial" | "unpaid";
    overdue: boolean;
  }>(sql, params);

  return rows.map((r) => ({
    ...r,
    amount_paise: Number(r.amount_paise),
    posted_paid_paise: Number(r.posted_paid_paise),
    outstanding_paise: Number(r.outstanding_paise),
  }));
}

export async function admitStudentTx(input: {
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
  const { rows } = await query<{ result: Record<string, unknown> }>(
    `SELECT public.admit_student(
      $1::uuid,
      $2::uuid,
      $3::text,
      $4::text,
      $5::text,
      $6::uuid,
      $7::text,
      $8::text,
      $9::date,
      $10::bigint,
      $11::date,
      $12::text,
      $13::uuid
    ) AS result`,
    [
      input.workspaceId,
      input.actorUserId,
      input.admissionNo,
      input.fullName,
      input.contact,
      input.batchId,
      input.guardianName ?? null,
      input.guardianContact ?? null,
      input.admittedOn ?? null,
      input.feePaise,
      input.dueDate ?? null,
      input.feeLabel,
      input.enquiryId ?? null,
    ]
  );

  return rows[0]?.result;
}

export async function saveAttendanceTx(input: {
  workspaceId: string;
  actorUserId: string;
  batchId: string;
  attendanceDate: string;
  records: {
    enrollmentId: string;
    status: "present" | "absent" | "late" | "leave";
  }[];
}) {
  const payload = JSON.stringify(
    input.records.map((r) => ({
      enrollment_id: r.enrollmentId,
      status: r.status,
    }))
  );

  const { rows } = await query<{ result: Record<string, unknown> }>(
    `SELECT public.save_attendance(
      $1::uuid,
      $2::uuid,
      $3::uuid,
      $4::date,
      $5::jsonb
    ) AS result`,
    [
      input.workspaceId,
      input.actorUserId,
      input.batchId,
      input.attendanceDate,
      payload,
    ]
  );

  return rows[0]?.result;
}

export async function recordPaymentTx(input: {
  workspaceId: string;
  actorUserId: string;
  obligationId: string;
  amountPaise: number;
  method: "cash" | "upi" | "bank_transfer" | "card" | "other";
  reference: string;
  idempotencyKey: string;
}) {
  const { rows } = await query<{ result: Record<string, unknown> }>(
    `SELECT public.record_payment(
      $1::uuid,
      $2::uuid,
      $3::uuid,
      $4::bigint,
      $5::public.payment_method,
      $6::text,
      $7::text
    ) AS result`,
    [
      input.workspaceId,
      input.actorUserId,
      input.obligationId,
      input.amountPaise,
      input.method,
      input.reference,
      input.idempotencyKey,
    ]
  );

  return rows[0]?.result;
}

export async function voidPaymentTx(input: {
  workspaceId: string;
  actorUserId: string;
  paymentId: string;
  reason: string;
}) {
  const { rows } = await query<{ result: Record<string, unknown> }>(
    `SELECT public.void_payment(
      $1::uuid,
      $2::uuid,
      $3::uuid,
      $4::text
    ) AS result`,
    [input.workspaceId, input.actorUserId, input.paymentId, input.reason]
  );

  return rows[0]?.result;
}

export async function getDashboardMetricsQuery(workspaceId: string) {
  const { rows } = await query<{ result: Record<string, unknown> }>(
    "SELECT public.get_dashboard_metrics($1::uuid) AS result",
    [workspaceId]
  );
  return rows[0]?.result;
}
