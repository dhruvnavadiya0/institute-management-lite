import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { recordPaymentSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = recordPaymentSchema.parse(body);

    const { data, error } = await supabase.rpc("record_payment", {
      p_workspace_id: session.workspaceId,
      p_obligation_id: parsed.obligationId,
      p_amount_paise: parsed.amountPaise,
      p_method: parsed.method,
      p_reference: parsed.reference,
      p_idempotency_key: parsed.idempotencyKey,
    });

    if (error) throw error;
    return jsonOk({ payment: data }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
