import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { directAdmissionSchema } from "@/lib/validation/schemas";
import { getDb } from "@/lib/db/sqlite";
import { admitStudentTx } from "@/lib/db/domain";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const batchId = searchParams.get("batchId");
    const activeParam = searchParams.get("active");

    const db = getDb();
    let sql = "SELECT * FROM students WHERE workspace_id = ?";
    const params: unknown[] = [session.workspaceId];

    if (activeParam === "true") sql += " AND active = 1";
    if (activeParam === "false") sql += " AND active = 0";
    if (q) {
      sql += " AND (full_name LIKE ? OR admission_no LIKE ? OR contact LIKE ?)";
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += " ORDER BY created_at DESC";

    const studentRows = db.prepare(sql).all(...params) as Array<
      Record<string, unknown> & { id: string; active: number }
    >;

    const enrollmentRows = db
      .prepare(
        `SELECT e.id, e.student_id, e.batch_id, e.status, e.joined_on,
                b.id AS b_id, b.name AS b_name, c.id AS c_id, c.name AS c_name
         FROM enrollments e
         JOIN batches b ON b.workspace_id = e.workspace_id AND b.id = e.batch_id
         JOIN courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
         WHERE e.workspace_id = ?`
      )
      .all(session.workspaceId) as Array<{
      id: string;
      student_id: string;
      batch_id: string;
      status: string;
      joined_on: string;
      b_id: string;
      b_name: string;
      c_id: string;
      c_name: string;
    }>;

    let students = studentRows.map((s) => ({
      ...s,
      active: Boolean(s.active),
      enrollments: enrollmentRows
        .filter((e) => e.student_id === s.id)
        .map((e) => ({
          id: e.id,
          batch_id: e.batch_id,
          status: e.status,
          joined_on: e.joined_on,
          batches: {
            id: e.b_id,
            name: e.b_name,
            courses: { id: e.c_id, name: e.c_name },
          },
        })),
    }));

    if (batchId && batchId !== "all") {
      students = students.filter((s) =>
        s.enrollments.some(
          (e) => e.batch_id === batchId && e.status === "active"
        )
      );
    }

    return jsonOk({ students });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = directAdmissionSchema.parse(body);

    const admission = admitStudentTx({
      workspaceId: session.workspaceId,
      actorUserId: session.userId,
      admissionNo: parsed.admissionNo,
      fullName: parsed.fullName,
      contact: parsed.contact,
      batchId: parsed.batchId,
      guardianName: parsed.guardianName ?? null,
      guardianContact: parsed.guardianContact ?? null,
      admittedOn: parsed.admittedOn,
      feePaise: parsed.feePaise,
      dueDate: parsed.dueDate,
      feeLabel: parsed.feeLabel,
    });

    return jsonOk({ admission }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
