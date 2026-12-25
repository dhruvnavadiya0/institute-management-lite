import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateEnquirySchema } from "@/lib/validation/schemas";
import { getDb } from "@/lib/db/sqlite";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = updateEnquirySchema.parse(body);

    const db = getDb();
    const existing = db
      .prepare(
        "SELECT id, status FROM enquiries WHERE workspace_id = ? AND id = ?"
      )
      .get(session.workspaceId, id) as { id: string; status: string } | undefined;

    if (!existing) return jsonError("Enquiry not found", 404);
    if (existing.status === "converted") {
      return jsonError("Converted enquiry cannot be edited here", 409);
    }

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
    if (parsed.interestedCourseId !== undefined) {
      sets.push("interested_course_id = ?");
      params.push(parsed.interestedCourseId);
    }
    if (parsed.source !== undefined) {
      sets.push("source = ?");
      params.push(parsed.source);
    }
    if (parsed.notes !== undefined) {
      sets.push("notes = ?");
      params.push(parsed.notes);
    }
    if (parsed.status !== undefined) {
      sets.push("status = ?");
      params.push(parsed.status);
    }

    params.push(session.workspaceId, id);
    db.prepare(
      `UPDATE enquiries SET ${sets.join(", ")} WHERE workspace_id = ? AND id = ?`
    ).run(...params);

    const row = db
      .prepare(
        `SELECT e.*, c.id AS c_id, c.name AS c_name
         FROM enquiries e
         LEFT JOIN courses c ON c.workspace_id = e.workspace_id AND c.id = e.interested_course_id
         WHERE e.workspace_id = ? AND e.id = ?`
      )
      .get(session.workspaceId, id) as Record<string, unknown> & {
      c_id: string | null;
      c_name: string | null;
    };

    const { c_id, c_name, ...rest } = row;
    return jsonOk({
      enquiry: { ...rest, courses: c_id ? { id: c_id, name: c_name } : null },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
