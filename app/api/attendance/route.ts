import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { saveAttendanceSchema } from "@/lib/validation/schemas";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { getTodayIST } from "@/lib/utils";
import { getDb } from "@/lib/db/sqlite";
import { saveAttendanceTx } from "@/lib/db/domain";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const batchId = searchParams.get("batchId");
    const date = searchParams.get("date") || getTodayIST();

    if (!batchId) {
      return jsonError("batchId query parameter is required", 400);
    }

    const db = getDb();
    const eligible = db
      .prepare(
        `SELECT e.id, e.student_id, e.joined_on, e.left_on, e.status,
                s.admission_no, s.full_name, s.active
         FROM enrollments e
         JOIN students s ON s.workspace_id = e.workspace_id AND s.id = e.student_id
         WHERE e.workspace_id = ? AND e.batch_id = ? AND e.joined_on <= ?
           AND (e.left_on IS NULL OR e.left_on >= ?)
           AND (e.status = 'active' OR e.left_on IS NOT NULL)
         ORDER BY e.joined_on ASC`
      )
      .all(session.workspaceId, batchId, date, date) as Array<{
      id: string;
      student_id: string;
      admission_no: string;
      full_name: string;
    }>;

    const eligibleIds = eligible.map((e) => e.id);
    const marks =
      eligibleIds.length > 0
        ? (db
            .prepare(
              `SELECT id, enrollment_id, attendance_date, status, updated_at
               FROM attendance
               WHERE workspace_id = ? AND attendance_date = ?
                 AND enrollment_id IN (${eligibleIds.map(() => "?").join(",")})`
            )
            .all(session.workspaceId, date, ...eligibleIds) as Array<{
            enrollment_id: string;
            status: "present" | "absent" | "late" | "leave";
            updated_at: string;
          }>)
        : [];

    const markMap = new Map(marks.map((m) => [m.enrollment_id, m]));

    const roster = eligible.map((e) => {
      const existing = markMap.get(e.id);
      return {
        enrollmentId: e.id,
        studentId: e.student_id,
        admissionNo: e.admission_no,
        fullName: e.full_name,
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

    const historyRows =
      eligibleIds.length > 0
        ? (db
            .prepare(
              `SELECT attendance_date, status
               FROM attendance
               WHERE workspace_id = ? AND enrollment_id IN (${eligibleIds.map(() => "?").join(",")})
               ORDER BY attendance_date DESC LIMIT 200`
            )
            .all(session.workspaceId, ...eligibleIds) as Array<{
            attendance_date: string;
            status: "present" | "absent" | "late" | "leave";
          }>)
        : [];

    const byDate = new Map<
      string,
      { present: number; absent: number; late: number; leave: number }
    >();
    for (const row of historyRows) {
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
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = saveAttendanceSchema.parse(body);

    const result = saveAttendanceTx({
      workspaceId: session.workspaceId,
      actorUserId: session.userId,
      batchId: parsed.batchId,
      attendanceDate: parsed.attendanceDate,
      records: parsed.records,
    });

    return jsonOk({ result });
  } catch (err) {
    return handleApiError(err);
  }
}
