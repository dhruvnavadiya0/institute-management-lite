import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { voidPaymentSchema } from "@/lib/validation/schemas";
import { voidPaymentTx } from "@/lib/db/domain";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = voidPaymentSchema.parse(body);

    const voided = voidPaymentTx({
      workspaceId: session.workspaceId,
      actorUserId: session.userId,
      paymentId: id,
      reason: parsed.reason,
    });

    return jsonOk({ voided });
  } catch (err) {
    return handleApiError(err);
  }
}
