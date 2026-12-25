import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateStudentSchema } from "@/lib/validation/schemas";
import { getDb } from "@/lib/db/sqlite";
import { listFeeBalances } from "@/lib/db/domain";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession();
    const db = getDb();

    const studentRow = db
      .prepare("SELECT * FROM students WHERE workspace_id = ? AND id = ?")
      .get(session.workspaceId, id) as
      | (Record<string, unknown> & { id: string; active: number })
      | undefined;

    if (!studentRow) return jsonError("Student not found", 404);

    const enrollmentRows = db
      .prepare(
        `SELECT e.id, e.batch_id, e.joined_on, e.left_on, e.status,
                b.id AS b_id, b.name AS b_name, b.schedule_text, c.id AS c_id, c.name AS c_name
         FROM enrollments e
         JOIN batches b ON b.workspace_id = e.workspace_id AND b.id = e.batch_id
         JOIN courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
         WHERE e.workspace_id = ? AND e.student_id = ?`
      )
      .all(session.workspaceId, id) as Array<{
      id: string;
      batch_id: string;
      joined_on: string;
      left_on: string | null;
      status: string;
      b_id: string;
      b_name: string;
      schedule_text: string;
      c_id: string;
      c_name: string;
    }>;

    const enrollments = enrollmentRows.map((e) => ({
      id: e.id,
      batch_id: e.batch_id,
      joined_on: e.joined_on,
      left_on: e.left_on,
      status: e.status,
      batches: {
        id: e.b_id,
        name: e.b_name,
        schedule_text: e.schedule_text,
        courses: { id: e.c_id, name: e.c_name },
      },
    }));

    const enrollmentIds = enrollments.map((e) => e.id);
    const fees =
      enrollmentIds.length > 0
        ? listFeeBalances(session.workspaceId, { enrollmentIds })
        : [];

    const attendance =
      enrollmentIds.length > 0
        ? db
            .prepare(
              `SELECT * FROM attendance
               WHERE workspace_id = ? AND enrollment_id IN (${enrollmentIds.map(() => "?").join(",")})
               ORDER BY attendance_date DESC LIMIT 30`
            )
            .all(session.workspaceId, ...enrollmentIds)
        : [];

    return jsonOk({
      student: {
        ...studentRow,
        active: Boolean(studentRow.active),
        enrollments,
      },
      fees,
      attendance,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = updateStudentSchema.parse(body);

    const db = getDb();
    const sets: string[] = ["updated_at = datetime('now')"];
    const params: unknown[] = [];

    if (parsed.fullName !== undefined) {
      sets.push("full_name = ?");
      params.push(parsed.fullName);
    }
    if (parsed.contact !== undefined) {
      sets.push("contact = ?");
      params.push(parsed.contact);
    }
    if (parsed.guardianName !== undefined) {
      sets.push("guardian_name = ?");
      params.push(parsed.guardianName);
    }
    if (parsed.guardianContact !== undefined) {
      sets.push("guardian_contact = ?");
      params.push(parsed.guardianContact);
    }
    if (parsed.active !== undefined) {
      sets.push("active = ?");
      params.push(parsed.active ? 1 : 0);
    }

    params.push(session.workspaceId, id);
    const info = db
      .prepare(
        `UPDATE students SET ${sets.join(", ")} WHERE workspace_id = ? AND id = ?`
      )
      .run(...params);

    if (info.changes === 0) return jsonError("Student not found", 404);

    const row = db
      .prepare("SELECT * FROM students WHERE workspace_id = ? AND id = ?")
      .get(session.workspaceId, id) as Record<string, unknown> & {
      active: number;
    };
    return jsonOk({ student: { ...row, active: Boolean(row.active) } });
  } catch (err) {
    return handleApiError(err);
  }
}
