import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { createEnquirySchema } from "@/lib/validation/schemas";

export async function GET(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim();

    let query = supabase
      .from("enquiries")
      .select("*, courses(id, name)")
      .eq("workspace_id", session.workspaceId)
      .order("created_at", { ascending: false });

    if (status && status !== "all") {
      query = query.eq("status", status as "new" | "contacted" | "interested" | "converted" | "lost");
    }

    if (q) {
      query = query.or(`full_name.ilike.%${q}%,contact.ilike.%${q}%`);
    }

    const { data, error } = await query;
    if (error) throw error;

    return jsonOk({ enquiries: data ?? [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = createEnquirySchema.parse(body);

    const { data, error } = await supabase
      .from("enquiries")
      .insert({
        workspace_id: session.workspaceId,
        full_name: parsed.fullName,
        contact: parsed.contact,
        interested_course_id: parsed.interestedCourseId ?? null,
        source: parsed.source,
        notes: parsed.notes,
        status: "new",
      })
      .select("*, courses(id, name)")
      .single();

    if (error) throw error;
    return jsonOk({ enquiry: data }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
