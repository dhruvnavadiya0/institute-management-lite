import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { createBatchSchema } from "@/lib/validation/schemas";
import { DbError, getDb } from "@/lib/db/sqlite";

export async function GET() {
  try {
    const { session } = await requireApiSession();
    const db = getDb();

    const batches = db
      .prepare(
        `SELECT b.*, c.id AS c_id, c.name AS c_name
         FROM batches b
         JOIN courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
         WHERE b.workspace_id = ?
         ORDER BY b.name ASC`
      )
      .all(session.workspaceId) as Array<
      Record<string, unknown> & {
        id: string;
        active: number;
        c_id: string;
        c_name: string;
      }
    >;

    const enrollments = db
      .prepare(
        "SELECT id, batch_id, status FROM enrollments WHERE workspace_id = ?"
      )
      .all(session.workspaceId) as Array<{
      id: string;
      batch_id: string;
      status: string;
    }>;

    const result = batches.map(({ c_id, c_name, active, ...rest }) => ({
      ...rest,
      active: Boolean(active),
      courses: { id: c_id, name: c_name },
      enrollments: enrollments.filter((e) => e.batch_id === rest.id),
    }));

    return jsonOk({ batches: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = createBatchSchema.parse(body);

    const db = getDb();
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO batches (id, workspace_id, course_id, name, schedule_text, fee_paise, active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        session.workspaceId,
        parsed.courseId,
        parsed.name,
        parsed.scheduleText,
        parsed.feePaise,
        parsed.active ? 1 : 0
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes("UNIQUE")) {
        throw new DbError("Batch name already exists for this course", "23505");
      }
      if (err instanceof Error && err.message.includes("FOREIGN KEY")) {
        throw new DbError("Course not found in workspace", "23503");
      }
      throw err;
    }

    const row = db
      .prepare(
        `SELECT b.*, c.id AS c_id, c.name AS c_name
         FROM batches b
         JOIN courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
         WHERE b.id = ?`
      )
      .get(id) as Record<string, unknown> & {
      active: number;
      c_id: string;
      c_name: string;
    };

    const { c_id, c_name, active, ...rest } = row;
    return jsonOk(
      {
        batch: {
          ...rest,
          active: Boolean(active),
          courses: { id: c_id, name: c_name },
        },
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
