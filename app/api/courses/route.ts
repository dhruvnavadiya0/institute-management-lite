import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { createCourseSchema } from "@/lib/validation/schemas";
import { DbError, getDb } from "@/lib/db/sqlite";

export async function GET() {
  try {
    const { session } = await requireApiSession();
    const db = getDb();

    const courses = db
      .prepare(
        "SELECT * FROM courses WHERE workspace_id = ? ORDER BY name ASC"
      )
      .all(session.workspaceId) as Array<
      Record<string, unknown> & { id: string; active: number }
    >;

    const batches = db
      .prepare(
        "SELECT id, course_id, name, active, fee_paise FROM batches WHERE workspace_id = ?"
      )
      .all(session.workspaceId) as Array<{
      id: string;
      course_id: string;
      name: string;
      active: number;
      fee_paise: number;
    }>;

    const result = courses.map((c) => ({
      ...c,
      active: Boolean(c.active),
      batches: batches
        .filter((b) => b.course_id === c.id)
        .map((b) => ({ ...b, active: Boolean(b.active) })),
    }));

    return jsonOk({ courses: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = createCourseSchema.parse(body);

    const db = getDb();
    const id = crypto.randomUUID();
    try {
      db.prepare(
        "INSERT INTO courses (id, workspace_id, name, description, active) VALUES (?, ?, ?, ?, ?)"
      ).run(
        id,
        session.workspaceId,
        parsed.name,
        parsed.description,
        parsed.active ? 1 : 0
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes("UNIQUE")) {
        throw new DbError("Course name already exists in workspace", "23505");
      }
      throw err;
    }

    const row = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(id) as Record<string, unknown> & { active: number };

    return jsonOk({ course: { ...row, active: Boolean(row.active) } }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
