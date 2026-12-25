import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { convertEnquirySchema } from "@/lib/validation/schemas";
import { getDb } from "@/lib/db/sqlite";
import { admitStudentTx } from "@/lib/db/domain";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = convertEnquirySchema.parse(body);

    const db = getDb();
    const enquiry = db
      .prepare(
        "SELECT id, full_name, contact, status FROM enquiries WHERE workspace_id = ? AND id = ?"
      )
      .get(session.workspaceId, id) as
      | { id: string; full_name: string; contact: string; status: string }
      | undefined;

    if (!enquiry) return jsonError("Enquiry not found", 404);

    const admission = admitStudentTx({
      workspaceId: session.workspaceId,
      actorUserId: session.userId,
      admissionNo: parsed.admissionNo,
      fullName: enquiry.full_name,
      contact: enquiry.contact,
      batchId: parsed.batchId,
      guardianName: parsed.guardianName ?? null,
      guardianContact: parsed.guardianContact ?? null,
      admittedOn: parsed.admittedOn,
      feePaise: parsed.feePaise,
      dueDate: parsed.dueDate,
      feeLabel: parsed.feeLabel,
      enquiryId: id,
    });

    return jsonOk({ admission }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
