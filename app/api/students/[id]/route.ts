import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { updateStudentSchema } from "@/lib/validation/schemas";
import type { Database } from "@/lib/db/database.types";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession();

    const { data: student, error } = await supabase
      .from("students")
      .select(
        "*, enrollments(id, batch_id, joined_on, left_on, status, batches(id, name, schedule_text, courses(id, name)))"
      )
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    if (!student) return jsonError("Student not found", 404);

    const enrollmentIds = (student.enrollments ?? []).map(
      (e: { id: string }) => e.id
    );

    const [feeRes, attRes] = await Promise.all([
      enrollmentIds.length > 0
        ? supabase
            .from("v_fee_balances")
            .select("*")
            .eq("workspace_id", session.workspaceId)
            .in("enrollment_id", enrollmentIds)
            .order("due_date", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      enrollmentIds.length > 0
        ? supabase
            .from("attendance")
            .select("*")
            .eq("workspace_id", session.workspaceId)
            .in("enrollment_id", enrollmentIds)
            .order("attendance_date", { ascending: false })
            .limit(30)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (feeRes.error) throw feeRes.error;
    if (attRes.error) throw attRes.error;

    return jsonOk({
      student,
      fees: feeRes.data ?? [],
      attendance: attRes.data ?? [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = updateStudentSchema.parse(body);

    const updates: Database["public"]["Tables"]["students"]["Update"] = {};
    if (parsed.fullName !== undefined) updates.full_name = parsed.fullName;
    if (parsed.contact !== undefined) updates.contact = parsed.contact;
    if (parsed.guardianName !== undefined)
      updates.guardian_name = parsed.guardianName;
    if (parsed.guardianContact !== undefined)
      updates.guardian_contact = parsed.guardianContact;
    if (parsed.active !== undefined) updates.active = parsed.active;

    const { data, error } = await supabase
      .from("students")
      .update(updates)
      .eq("workspace_id", session.workspaceId)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) return jsonError("Student not found", 404);
    return jsonOk({ student: data });
  } catch (err) {
    return handleApiError(err);
  }
}
