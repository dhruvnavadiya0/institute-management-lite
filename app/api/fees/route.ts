import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";

export async function GET(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status"); // all | unpaid | partial | paid | overdue
    const q = searchParams.get("q")?.trim().toLowerCase();

    const [balRes, studentsRes, batchesRes, paymentsRes] = await Promise.all([
      supabase
        .from("v_fee_balances")
        .select("*")
        .eq("workspace_id", session.workspaceId)
        .order("due_date", { ascending: true }),
      supabase
        .from("students")
        .select("id, admission_no, full_name, contact")
        .eq("workspace_id", session.workspaceId),
      supabase
        .from("batches")
        .select("id, name, courses(name)")
        .eq("workspace_id", session.workspaceId),
      supabase
        .from("payments")
        .select("*")
        .eq("workspace_id", session.workspaceId)
        .order("paid_at", { ascending: false })
        .limit(100),
    ]);

    if (balRes.error) throw balRes.error;
    if (studentsRes.error) throw studentsRes.error;
    if (batchesRes.error) throw batchesRes.error;
    if (paymentsRes.error) throw paymentsRes.error;

    const studentMap = new Map(
      (studentsRes.data ?? []).map((s) => [s.id, s])
    );
    const batchMap = new Map((batchesRes.data ?? []).map((b) => [b.id, b]));

    let fees = (balRes.data ?? []).map((row) => {
      const student = row.student_id ? studentMap.get(row.student_id) : null;
      const batch = row.batch_id ? batchMap.get(row.batch_id) : null;
      return {
        ...row,
        studentName: student?.full_name ?? "Unknown",
        admissionNo: student?.admission_no ?? "",
        contact: student?.contact ?? "",
        batchName: batch?.name ?? "Unknown",
      };
    });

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

    const obligationStudentMap = new Map(
      fees.map((f) => [f.obligation_id, { studentName: f.studentName, admissionNo: f.admissionNo, batchName: f.batchName }])
    );

    const payments = (paymentsRes.data ?? []).map((p) => {
      const meta = obligationStudentMap.get(p.obligation_id);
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
