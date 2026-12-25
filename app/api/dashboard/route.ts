import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";

export async function GET() {
  try {
    const { supabase, session } = await requireApiSession();

    const [metricsRes, enquiriesRes, duesRes, studentsRes, batchesRes] =
      await Promise.all([
        supabase.rpc("get_dashboard_metrics", {
          p_workspace_id: session.workspaceId,
        }),
        supabase
          .from("enquiries")
          .select("id, full_name, contact, status, source, created_at, courses(name)")
          .eq("workspace_id", session.workspaceId)
          .in("status", ["new", "contacted", "interested"])
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("v_fee_balances")
          .select("*")
          .eq("workspace_id", session.workspaceId)
          .gt("outstanding_paise", 0)
          .order("due_date", { ascending: true })
          .limit(8),
        supabase
          .from("students")
          .select("id, full_name, admission_no")
          .eq("workspace_id", session.workspaceId),
        supabase
          .from("batches")
          .select("id, name")
          .eq("workspace_id", session.workspaceId),
      ]);

    if (metricsRes.error) throw metricsRes.error;
    if (enquiriesRes.error) throw enquiriesRes.error;
    if (duesRes.error) throw duesRes.error;
    if (studentsRes.error) throw studentsRes.error;
    if (batchesRes.error) throw batchesRes.error;

    const studentMap = new Map(
      (studentsRes.data ?? []).map((s) => [s.id, s])
    );
    const batchMap = new Map((batchesRes.data ?? []).map((b) => [b.id, b]));

    const dueList = (duesRes.data ?? []).map((d) => ({
      ...d,
      studentName: d.student_id
        ? studentMap.get(d.student_id)?.full_name ?? "Unknown"
        : "Unknown",
      admissionNo: d.student_id
        ? studentMap.get(d.student_id)?.admission_no ?? ""
        : "",
      batchName: d.batch_id
        ? batchMap.get(d.batch_id)?.name ?? "Unknown"
        : "Unknown",
    }));

    return jsonOk({
      metrics: metricsRes.data,
      openEnquiries: enquiriesRes.data ?? [],
      dueList,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
