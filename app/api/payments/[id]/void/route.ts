import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { voidPaymentSchema } from "@/lib/validation/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = voidPaymentSchema.parse(body);

    const { data, error } = await supabase.rpc("void_payment", {
      p_workspace_id: session.workspaceId,
      p_payment_id: id,
      p_reason: parsed.reason,
    });

    if (error) throw error;
    return jsonOk({ voided: data });
  } catch (err) {
    return handleApiError(err);
  }
}
