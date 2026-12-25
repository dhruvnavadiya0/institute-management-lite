import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateCourseSchema } from "@/lib/validation/schemas";
import { DbError, getDb } from "@/lib/db/sqlite";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = updateCourseSchema.parse(body);

    const db = getDb();
    const sets: string[] = ["updated_at = datetime('now')"];
    const params: unknown[] = [];
    if (parsed.name !== undefined) {
      sets.push("name = ?");
      params.push(parsed.name);
    }
    if (parsed.description !== undefined) {
      sets.push("description = ?");
      params.push(parsed.description);
    }
    if (parsed.active !== undefined) {
      sets.push("active = ?");
      params.push(parsed.active ? 1 : 0);
    }
    params.push(session.workspaceId, id);

    try {
      const info = db
        .prepare(
          `UPDATE courses SET ${sets.join(", ")} WHERE workspace_id = ? AND id = ?`
        )
        .run(...params);
      if (info.changes === 0) return jsonError("Course not found", 404);
    } catch (err) {
      if (err instanceof Error && err.message.includes("UNIQUE")) {
        throw new DbError("Course name already exists in workspace", "23505");
      }
      throw err;
    }

    const row = db
      .prepare("SELECT * FROM courses WHERE workspace_id = ? AND id = ?")
      .get(session.workspaceId, id) as Record<string, unknown> & {
      active: number;
    };
    return jsonOk({ course: { ...row, active: Boolean(row.active) } });
  } catch (err) {
    return handleApiError(err);
  }
}
