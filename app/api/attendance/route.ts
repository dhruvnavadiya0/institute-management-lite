import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { saveAttendanceSchema } from "@/lib/validation/schemas";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { getTodayIST } from "@/lib/utils";

export async function GET(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const batchId = searchParams.get("batchId");
    const date = searchParams.get("date") || getTodayIST();

    if (!batchId) {
      return jsonError("batchId query parameter is required", 400);
    }

    const { data: enrollments, error: enrErr } = await supabase
      .from("enrollments")
      .select("id, student_id, joined_on, left_on, status, students(id, admission_no, full_name, active)")
      .eq("workspace_id", session.workspaceId)
      .eq("batch_id", batchId)
      .lte("joined_on", date)
      .order("joined_on", { ascending: true });

    if (enrErr) throw enrErr;

    const eligible = (enrollments ?? []).filter(
      (e) =>
        (e.left_on === null || e.left_on >= date) &&
        (e.status === "active" || e.left_on !== null)
    );

    const eligibleIds = eligible.map((e) => e.id);
    const { data: marks, error: attErr } =
      eligibleIds.length > 0
        ? await supabase
            .from("attendance")
            .select("id, enrollment_id, attendance_date, status, updated_at")
            .eq("workspace_id", session.workspaceId)
            .eq("attendance_date", date)
            .in("enrollment_id", eligibleIds)
        : { data: [], error: null };

    if (attErr) throw attErr;

    const markMap = new Map(
      (marks ?? []).map((m) => [m.enrollment_id, m])
    );

    const roster = eligible.map((e) => {
      const student = e.students as unknown as {
        id: string;
        admission_no: string;
        full_name: string;
        active: boolean;
      };
      const existing = markMap.get(e.id);
      return {
        enrollmentId: e.id,
        studentId: student.id,
        admissionNo: student.admission_no,
        fullName: student.full_name,
        status: existing?.status ?? null,
        updatedAt: existing?.updated_at ?? null,
      };
    });

    const counts = { present: 0, absent: 0, late: 0, leave: 0 };
    let unmarked = 0;
    for (const r of roster) {
      if (!r.status) unmarked++;
      else counts[r.status]++;
    }

    // Also fetch recent 10 dates of batch attendance history
    const { data: historyRows, error: histErr } =
      eligibleIds.length > 0
        ? await supabase
            .from("attendance")
            .select("attendance_date, status")
            .eq("workspace_id", session.workspaceId)
            .in("enrollment_id", eligibleIds)
            .order("attendance_date", { ascending: false })
            .limit(200)
        : { data: [], error: null };

    if (histErr) throw histErr;

    const byDate = new Map<string, { present: number; absent: number; late: number; leave: number }>();
    for (const row of historyRows ?? []) {
      const bucket = byDate.get(row.attendance_date) ?? {
        present: 0,
        absent: 0,
        late: 0,
        leave: 0,
      };
      bucket[row.status]++;
      byDate.set(row.attendance_date, bucket);
    }

    const history = Array.from(byDate.entries())
      .slice(0, 10)
      .map(([d, c]) => ({
        date: d,
        ...c,
        ratePercent: calculateAttendanceRate(c),
      }));

    return jsonOk({
      batchId,
      date,
      roster,
      summary: {
        ...counts,
        unmarked,
        eligibleTotal: roster.length,
        ratePercent: calculateAttendanceRate(counts),
      },
      history,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = saveAttendanceSchema.parse(body);

    const { data, error } = await supabase.rpc("save_attendance", {
      p_workspace_id: session.workspaceId,
      p_batch_id: parsed.batchId,
      p_attendance_date: parsed.attendanceDate,
      p_records: parsed.records.map((r) => ({
        enrollment_id: r.enrollmentId,
        status: r.status,
      })),
    });

    if (error) throw error;
    return jsonOk({ result: data });
  } catch (err) {
    return handleApiError(err);
  }
}
