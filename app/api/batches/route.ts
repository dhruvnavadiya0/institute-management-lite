import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { createBatchSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const { supabase, session } = await requireApiSession();
    const { data, error } = await supabase
      .from("batches")
      .select("*, courses(id, name), enrollments(id, status)")
      .eq("workspace_id", session.workspaceId)
      .order("name", { ascending: true });

    if (error) throw error;
    return jsonOk({ batches: data ?? [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = createBatchSchema.parse(body);

    const { data, error } = await supabase
      .from("batches")
      .insert({
        workspace_id: session.workspaceId,
        course_id: parsed.courseId,
        name: parsed.name,
        schedule_text: parsed.scheduleText,
        fee_paise: parsed.feePaise,
        active: parsed.active,
      })
      .select("*, courses(id, name)")
      .single();

    if (error) throw error;
    return jsonOk({ batch: data }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
