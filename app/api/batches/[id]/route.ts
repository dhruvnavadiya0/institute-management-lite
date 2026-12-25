import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateBatchSchema } from "@/lib/validation/schemas";
import type { Database } from "@/lib/db/database.types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = updateBatchSchema.parse(body);

    const updates: Database["public"]["Tables"]["batches"]["Update"] = {};
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.scheduleText !== undefined)
      updates.schedule_text = parsed.scheduleText;
    if (parsed.feePaise !== undefined) updates.fee_paise = parsed.feePaise;
    if (parsed.active !== undefined) updates.active = parsed.active;

    const { data, error } = await supabase
      .from("batches")
      .update(updates)
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .select("*, courses(id, name)")
      .maybeSingle();

    if (error) throw error;
    if (!data) return jsonError("Batch not found", 404);
    return jsonOk({ batch: data });
  } catch (err) {
    return handleApiError(err);
  }
}
