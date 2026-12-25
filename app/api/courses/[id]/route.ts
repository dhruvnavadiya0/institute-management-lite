import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateCourseSchema } from "@/lib/validation/schemas";
import type { Database } from "@/lib/db/database.types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = updateCourseSchema.parse(body);

    const updates: Database["public"]["Tables"]["courses"]["Update"] = {};
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.description !== undefined) updates.description = parsed.description;
    if (parsed.active !== undefined) updates.active = parsed.active;

    const { data, error } = await supabase
      .from("courses")
      .update(updates)
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) return jsonError("Course not found", 404);
    return jsonOk({ course: data });
  } catch (err) {
    return handleApiError(err);
  }
}
