import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { getDb } from "@/lib/db/sqlite";
import { listFeeBalances } from "@/lib/db/domain";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim().toLowerCase();

    const db = getDb();
    const balances = listFeeBalances(session.workspaceId);

    const students = db
      .prepare(
        "SELECT id, admission_no, full_name, contact FROM students WHERE workspace_id = ?"
      )
      .all(session.workspaceId) as Array<{
      id: string;
      admission_no: string;
      full_name: string;
      contact: string;
    }>;

    const batches = db
      .prepare("SELECT id, name FROM batches WHERE workspace_id = ?")
      .all(session.workspaceId) as Array<{ id: string; name: string }>;

    const paymentRows = db
      .prepare(
        "SELECT * FROM payments WHERE workspace_id = ? ORDER BY paid_at DESC LIMIT 100"
      )
      .all(session.workspaceId) as Array<
      Record<string, unknown> & { obligation_id: string }
    >;

    const studentMap = new Map(students.map((s) => [s.id, s]));
    const batchMap = new Map(batches.map((b) => [b.id, b]));

    const allFees = balances.map((row) => {
      const student = studentMap.get(row.student_id);
      const batch = batchMap.get(row.batch_id);
      return {
        ...row,
        studentName: student?.full_name ?? "Unknown",
        admissionNo: student?.admission_no ?? "",
        contact: student?.contact ?? "",
        batchName: batch?.name ?? "Unknown",
      };
    });

    const obligationMeta = new Map(
      allFees.map((f) => [
        f.obligation_id,
        {
          studentName: f.studentName,
          admissionNo: f.admissionNo,
          batchName: f.batchName,
        },
      ])
    );

    let fees = allFees;
    if (status === "overdue") {
      fees = fees.filter((f) => f.overdue);
    } else if (status && status !== "all") {
      fees = fees.filter((f) => f.payment_status === status);
    }

    if (q) {
      fees = fees.filter(
        (f) =>
          f.studentName.toLowerCase().includes(q) ||
          f.admissionNo.toLowerCase().includes(q) ||
          f.batchName.toLowerCase().includes(q)
      );
    }

    const payments = paymentRows.map((p) => {
      const meta = obligationMeta.get(p.obligation_id);
      return {
        ...p,
        studentName: meta?.studentName ?? "",
        admissionNo: meta?.admissionNo ?? "",
        batchName: meta?.batchName ?? "",
      };
    });

    return jsonOk({ fees, payments });
  } catch (err) {
    return handleApiError(err);
  }
}
