import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { convertEnquirySchema } from "@/lib/validation/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = convertEnquirySchema.parse(body);

    const { data: enquiry, error: eqErr } = await supabase
      .from("enquiries")
      .select("id, full_name, contact, status")
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .maybeSingle();

    if (eqErr) throw eqErr;
    if (!enquiry) return jsonError("Enquiry not found", 404);

    const { data, error } = await supabase.rpc("admit_student", {
      p_workspace_id: session.workspaceId,
      p_admission_no: parsed.admissionNo,
      p_full_name: enquiry.full_name,
      p_contact: enquiry.contact,
      p_batch_id: parsed.batchId,
      p_guardian_name: parsed.guardianName ?? undefined,
      p_guardian_contact: parsed.guardianContact ?? undefined,
      p_admitted_on: parsed.admittedOn ?? undefined,
      p_fee_paise: parsed.feePaise,
      p_due_date: parsed.dueDate ?? undefined,
      p_fee_label: parsed.feeLabel,
      p_enquiry_id: id,
    });

    if (error) throw error;
    return jsonOk({ admission: data }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
