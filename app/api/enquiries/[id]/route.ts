import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateEnquirySchema } from "@/lib/validation/schemas";
import type { Database } from "@/lib/db/database.types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = updateEnquirySchema.parse(body);

    const { data: existing, error: fetchError } = await supabase
      .from("enquiries")
      .select("id, status")
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!existing) return jsonError("Enquiry not found", 404);
    if (existing.status === "converted") {
      return jsonError("Converted enquiry cannot be edited here", 409);
    }

    const updates: Database["public"]["Tables"]["enquiries"]["Update"] = {};
    if (parsed.fullName !== undefined) updates.full_name = parsed.fullName;
    if (parsed.contact !== undefined) updates.contact = parsed.contact;
    if (parsed.interestedCourseId !== undefined)
      updates.interested_course_id = parsed.interestedCourseId;
    if (parsed.source !== undefined) updates.source = parsed.source;
    if (parsed.notes !== undefined) updates.notes = parsed.notes;
    if (parsed.status !== undefined) updates.status = parsed.status;

    const { data, error } = await supabase
      .from("enquiries")
      .update(updates)
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .select("*, courses(id, name)")
      .single();

    if (error) throw error;
    return jsonOk({ enquiry: data });
  } catch (err) {
    return handleApiError(err);
  }
}
