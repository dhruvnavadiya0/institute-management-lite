import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { getDb } from "@/lib/db/sqlite";
import { getDashboardMetricsQuery, listFeeBalances } from "@/lib/db/domain";

export async function GET() {
  try {
    const { session } = await requireApiSession();
    const db = getDb();

    const metrics = getDashboardMetricsQuery(session.workspaceId);

    const openEnquiriesRows = db
      .prepare(
        `SELECT eq.id, eq.full_name, eq.contact, eq.status, eq.source, eq.created_at, c.name AS c_name
         FROM enquiries eq
         LEFT JOIN courses c ON c.workspace_id = eq.workspace_id AND c.id = eq.interested_course_id
         WHERE eq.workspace_id = ? AND eq.status IN ('new', 'contacted', 'interested')
         ORDER BY eq.created_at DESC LIMIT 6`
      )
      .all(session.workspaceId) as Array<{
      id: string;
      full_name: string;
      contact: string;
      status: string;
      source: string;
      created_at: string;
      c_name: string | null;
    }>;

    const openEnquiries = openEnquiriesRows.map(({ c_name, ...rest }) => ({
      ...rest,
      courses: c_name ? { name: c_name } : null,
    }));

    const dues = listFeeBalances(session.workspaceId, {
      onlyOutstanding: true,
    }).slice(0, 8);

    const students = db
      .prepare(
        "SELECT id, full_name, admission_no FROM students WHERE workspace_id = ?"
      )
      .all(session.workspaceId) as Array<{
      id: string;
      full_name: string;
      admission_no: string;
    }>;
    const batches = db
      .prepare("SELECT id, name FROM batches WHERE workspace_id = ?")
      .all(session.workspaceId) as Array<{ id: string; name: string }>;

    const studentMap = new Map(students.map((s) => [s.id, s]));
    const batchMap = new Map(batches.map((b) => [b.id, b]));

    const dueList = dues.map((d) => ({
      ...d,
      studentName: studentMap.get(d.student_id)?.full_name ?? "Unknown",
      admissionNo: studentMap.get(d.student_id)?.admission_no ?? "",
      batchName: batchMap.get(d.batch_id)?.name ?? "Unknown",
    }));

    return jsonOk({
      metrics,
      openEnquiries,
      dueList,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
