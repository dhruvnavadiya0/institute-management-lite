import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { directAdmissionSchema } from "@/lib/validation/schemas";

export async function GET(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const batchId = searchParams.get("batchId");
    const activeParam = searchParams.get("active");

    let query = supabase
      .from("students")
      .select(
        "*, enrollments(id, batch_id, status, joined_on, batches(id, name, courses(id, name)))"
      )
      .eq("workspace_id", session.workspaceId)
      .order("created_at", { ascending: false });

    if (activeParam === "true") query = query.eq("active", true);
    if (activeParam === "false") query = query.eq("active", false);

    if (q) {
      query = query.or(
        `full_name.ilike.%${q}%,admission_no.ilike.%${q}%,contact.ilike.%${q}%`
      );
    }

    const { data, error } = await query;
    if (error) throw error;

    let students = data ?? [];
    if (batchId && batchId !== "all") {
      students = students.filter((s) =>
        (s.enrollments ?? []).some(
          (e: { batch_id: string; status: string }) =>
            e.batch_id === batchId && e.status === "active"
        )
      );
    }

    return jsonOk({ students });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = directAdmissionSchema.parse(body);

    const { data, error } = await supabase.rpc("admit_student", {
      p_workspace_id: session.workspaceId,
      p_admission_no: parsed.admissionNo,
      p_full_name: parsed.fullName,
      p_contact: parsed.contact,
      p_batch_id: parsed.batchId,
      p_guardian_name: parsed.guardianName ?? undefined,
      p_guardian_contact: parsed.guardianContact ?? undefined,
      p_admitted_on: parsed.admittedOn ?? undefined,
      p_fee_paise: parsed.feePaise,
      p_due_date: parsed.dueDate ?? undefined,
      p_fee_label: parsed.feeLabel,
      p_enquiry_id: undefined,
    });

    if (error) throw error;
    return jsonOk({ admission: data }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
