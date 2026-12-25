import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { createEnquirySchema } from "@/lib/validation/schemas";
import { getDb } from "@/lib/db/sqlite";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim();

    const db = getDb();
    let sql = `
      SELECT e.*, c.id AS c_id, c.name AS c_name
      FROM enquiries e
      LEFT JOIN courses c
        ON c.workspace_id = e.workspace_id AND c.id = e.interested_course_id
      WHERE e.workspace_id = ?
    `;
    const params: unknown[] = [session.workspaceId];

    if (status && status !== "all") {
      sql += " AND e.status = ?";
      params.push(status);
    }
    if (q) {
      sql += " AND (e.full_name LIKE ? OR e.contact LIKE ?)";
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += " ORDER BY e.created_at DESC";

    const rows = db.prepare(sql).all(...params) as Array<
      Record<string, unknown> & { c_id: string | null; c_name: string | null }
    >;

    const enquiries = rows.map(({ c_id, c_name, ...rest }) => ({
      ...rest,
      courses: c_id ? { id: c_id, name: c_name } : null,
    }));

    return jsonOk({ enquiries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { session } = await requireApiSession(["admin", "staff"]);
    const body = await request.json();
    const parsed = createEnquirySchema.parse(body);

    const db = getDb();
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO enquiries (id, workspace_id, full_name, contact, interested_course_id, source, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new')`
    ).run(
      id,
      session.workspaceId,
      parsed.fullName,
      parsed.contact,
      parsed.interestedCourseId ?? null,
      parsed.source,
      parsed.notes
    );

    const row = db
      .prepare(
        `SELECT e.*, c.id AS c_id, c.name AS c_name
         FROM enquiries e
         LEFT JOIN courses c ON c.workspace_id = e.workspace_id AND c.id = e.interested_course_id
         WHERE e.id = ?`
      )
      .get(id) as Record<string, unknown> & {
      c_id: string | null;
      c_name: string | null;
    };

    const { c_id, c_name, ...rest } = row;
    return jsonOk(
      { enquiry: { ...rest, courses: c_id ? { id: c_id, name: c_name } : null } },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
