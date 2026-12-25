import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { createCourseSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const { supabase, session } = await requireApiSession();
    const { data, error } = await supabase
      .from("courses")
      .select("*, batches(id, name, active, fee_paise)")
      .eq("workspace_id", session.workspaceId)
      .order("name", { ascending: true });

    if (error) throw error;
    return jsonOk({ courses: data ?? [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession(["admin"]);
    const body = await request.json();
    const parsed = createCourseSchema.parse(body);

    const { data, error } = await supabase
      .from("courses")
      .insert({
        workspace_id: session.workspaceId,
        name: parsed.name,
        description: parsed.description,
        active: parsed.active,
      })
      .select("*")
      .single();

    if (error) throw error;
    return jsonOk({ course: data }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
