import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateBatchSchema } from "@/lib/validation/schemas";
import { DbError, getDb } from "@/lib/db/sqlite";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = updateBatchSchema.parse(body);

    const db = getDb();
    const sets: string[] = ["updated_at = datetime('now')"];
    const params: unknown[] = [];
    if (parsed.name !== undefined) {
      sets.push("name = ?");
      params.push(parsed.name);
    }
    if (parsed.scheduleText !== undefined) {
      sets.push("schedule_text = ?");
      params.push(parsed.scheduleText);
    }
    if (parsed.feePaise !== undefined) {
      sets.push("fee_paise = ?");
      params.push(parsed.feePaise);
    }
    if (parsed.active !== undefined) {
      sets.push("active = ?");
      params.push(parsed.active ? 1 : 0);
    }
    params.push(session.workspaceId, id);

    try {
      const info = db
        .prepare(
          `UPDATE batches SET ${sets.join(", ")} WHERE workspace_id = ? AND id = ?`
        )
        .run(...params);
      if (info.changes === 0) return jsonError("Batch not found", 404);
    } catch (err) {
      if (err instanceof Error && err.message.includes("UNIQUE")) {
        throw new DbError("Batch name already exists for this course", "23505");
      }
      throw err;
    }

    const row = db
      .prepare(
        `SELECT b.*, c.id AS c_id, c.name AS c_name
         FROM batches b
         JOIN courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
         WHERE b.workspace_id = ? AND b.id = ?`
      )
      .get(session.workspaceId, id) as Record<string, unknown> & {
      active: number;
      c_id: string;
      c_name: string;
    };

    const { c_id, c_name, active, ...rest } = row;
    return jsonOk({
      batch: {
        ...rest,
        active: Boolean(active),
        courses: { id: c_id, name: c_name },
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
