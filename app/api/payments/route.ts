import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { recordPaymentSchema } from "@/lib/validation/schemas";
import { recordPaymentTx } from "@/lib/db/domain";

export async function POST(request: NextRequest) {
  try {
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = recordPaymentSchema.parse(body);

    const payment = recordPaymentTx({
      workspaceId: session.workspaceId,
      actorUserId: session.userId,
      obligationId: parsed.obligationId,
      amountPaise: parsed.amountPaise,
      method: parsed.method,
      reference: parsed.reference,
      idempotencyKey: parsed.idempotencyKey,
    });

    return jsonOk({ payment }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
