import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  requireApiSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { checkRateLimit, getClientIp } from "@/lib/api/rate-limit";
import { query } from "@/lib/db/pool";
import {
  admitStudentTx,
  getDashboardMetricsQuery,
  listFeeBalances,
  recordPaymentTx,
  saveAttendanceTx,
  voidPaymentTx,
} from "@/lib/db/domain";
import {
  convertEnquirySchema,
  createBatchSchema,
  createCourseSchema,
  createEnquirySchema,
  directAdmissionSchema,
  recordPaymentSchema,
  saveAttendanceSchema,
  updateBatchSchema,
  updateCourseSchema,
  updateEnquirySchema,
  updateStudentSchema,
  voidPaymentSchema,
} from "@/lib/validation/schemas";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { getMonthStartIST, getTodayIST } from "@/lib/utils";
import { classifyIntent } from "@/lib/ai/provider";
import { executeIntentQuery } from "@/lib/ai/query-handlers";

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

const askSchema = z.object({
  question: z.string().trim().min(2, "Please enter a question").max(400),
});

async function dispatch(
  request: NextRequest,
  method: string,
  segments: string[]
): Promise<Response> {
  try {
    const [r0, r1, r2] = segments;

    // -----------------------------------------------------------------------
    // Auth
    // -----------------------------------------------------------------------
    if (r0 === "auth" && r1 === "login" && method === "POST") {
      const ip = getClientIp(request);
      const rl = checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return NextResponse.json(
          {
            error: `Too many sign-in attempts. Please wait ${rl.retryAfterSeconds}s and try again.`,
          },
          {
            status: 429,
            headers: { "Retry-After": String(rl.retryAfterSeconds) },
          }
        );
      }

      const body = await request.json();
      const { email, password } = loginSchema.parse(body);

      const { rows } = await query<{
        id: string;
        email: string;
        password_hash: string;
        active: boolean;
      }>(
        "SELECT id, email, password_hash, active FROM public.users WHERE lower(email) = lower($1) LIMIT 1",
        [email]
      );

      const user = rows[0];
      if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
        return jsonError("Invalid email or password", 401);
      }

      const token = createSessionToken(user.id);
      const res = NextResponse.json({ ok: true, email: user.email });
      res.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }

    if (r0 === "auth" && r1 === "logout" && method === "POST") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
      return res;
    }

    // -----------------------------------------------------------------------
    // Dashboard
    // -----------------------------------------------------------------------
    if (r0 === "dashboard" && !r1 && method === "GET") {
      const { session } = await requireApiSession();

      const [metrics, enqRes, dues, stuRes, batRes] = await Promise.all([
        getDashboardMetricsQuery(session.workspaceId),
        query<{
          id: string;
          full_name: string;
          contact: string;
          status: string;
          source: string;
          created_at: string;
          course_name: string | null;
        }>(
          `SELECT eq.id, eq.full_name, eq.contact, eq.status, eq.source, eq.created_at::text AS created_at,
                  c.name AS course_name
           FROM public.enquiries eq
           LEFT JOIN public.courses c ON c.workspace_id = eq.workspace_id AND c.id = eq.interested_course_id
           WHERE eq.workspace_id = $1 AND eq.status IN ('new', 'contacted', 'interested')
           ORDER BY eq.created_at DESC LIMIT 6`,
          [session.workspaceId]
        ),
        listFeeBalances(session.workspaceId, { onlyOutstanding: true }),
        query<{ id: string; full_name: string; admission_no: string }>(
          "SELECT id, full_name, admission_no FROM public.students WHERE workspace_id = $1",
          [session.workspaceId]
        ),
        query<{ id: string; name: string }>(
          "SELECT id, name FROM public.batches WHERE workspace_id = $1",
          [session.workspaceId]
        ),
      ]);

      const studentMap = new Map(stuRes.rows.map((s) => [s.id, s]));
      const batchMap = new Map(batRes.rows.map((b) => [b.id, b]));

      const openEnquiries = enqRes.rows.map(({ course_name, ...rest }) => ({
        ...rest,
        courses: course_name ? { name: course_name } : null,
      }));

      const dueList = dues.slice(0, 8).map((d) => ({
        ...d,
        studentName: studentMap.get(d.student_id)?.full_name ?? "Unknown",
        admissionNo: studentMap.get(d.student_id)?.admission_no ?? "",
        batchName: batchMap.get(d.batch_id)?.name ?? "Unknown",
      }));

      return jsonOk({ metrics, openEnquiries, dueList });
    }

    // -----------------------------------------------------------------------
    // Enquiries
    // -----------------------------------------------------------------------
    if (r0 === "enquiries" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const { searchParams } = new URL(request.url);
        const status = searchParams.get("status");
        const q = searchParams.get("q")?.trim();

        let sql = `
          SELECT e.id, e.workspace_id, e.full_name, e.contact, e.interested_course_id,
                 e.source, e.notes, e.status, e.converted_student_id,
                 e.created_at::text AS created_at, e.updated_at::text AS updated_at,
                 c.id AS c_id, c.name AS c_name
          FROM public.enquiries e
          LEFT JOIN public.courses c
            ON c.workspace_id = e.workspace_id AND c.id = e.interested_course_id
          WHERE e.workspace_id = $1
        `;
        const params: unknown[] = [session.workspaceId];

        if (status && status !== "all") {
          params.push(status);
          sql += ` AND e.status = $${params.length}::public.enquiry_status`;
        }
        if (q) {
          params.push(`%${q}%`);
          sql += ` AND (e.full_name ILIKE $${params.length} OR e.contact ILIKE $${params.length})`;
        }
        sql += " ORDER BY e.created_at DESC";

        const { rows } = await query<
          Record<string, unknown> & { c_id: string | null; c_name: string | null }
        >(sql, params);

        return jsonOk({
          enquiries: rows.map(({ c_id, c_name, ...rest }) => ({
            ...rest,
            courses: c_id ? { id: c_id, name: c_name } : null,
          })),
        });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin", "staff"]);
        const body = await request.json();
        const parsed = createEnquirySchema.parse(body);

        const { rows } = await query<{ id: string }>(
          `INSERT INTO public.enquiries (workspace_id, full_name, contact, interested_course_id, source, notes, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'new')
           RETURNING id`,
          [
            session.workspaceId,
            parsed.fullName,
            parsed.contact,
            parsed.interestedCourseId ?? null,
            parsed.source,
            parsed.notes,
          ]
        );

        const { rows: fullRows } = await query<
          Record<string, unknown> & { c_id: string | null; c_name: string | null }
        >(
          `SELECT e.*, c.id AS c_id, c.name AS c_name
           FROM public.enquiries e
           LEFT JOIN public.courses c ON c.workspace_id = e.workspace_id AND c.id = e.interested_course_id
           WHERE e.id = $1`,
          [rows[0].id]
        );

        const { c_id, c_name, ...rest } = fullRows[0];
        return jsonOk(
          { enquiry: { ...rest, courses: c_id ? { id: c_id, name: c_name } : null } },
          201
        );
      }
    }

    if (r0 === "enquiries" && r1 && !r2 && method === "PATCH") {
      const { session } = await requireApiSession(["admin", "staff"]);
      const body = await request.json();
      const parsed = updateEnquirySchema.parse(body);

      const { rows: existingRows } = await query<{ id: string; status: string }>(
        "SELECT id, status FROM public.enquiries WHERE workspace_id = $1 AND id = $2",
        [session.workspaceId, r1]
      );
      if (!existingRows[0]) return jsonError("Enquiry not found", 404);
      if (existingRows[0].status === "converted") {
        return jsonError("Converted enquiry cannot be edited here", 409);
      }

      const sets: string[] = [];
      const params: unknown[] = [];
      if (parsed.fullName !== undefined) {
        params.push(parsed.fullName);
        sets.push(`full_name = $${params.length}`);
      }
      if (parsed.contact !== undefined) {
        params.push(parsed.contact);
        sets.push(`contact = $${params.length}`);
      }
      if (parsed.interestedCourseId !== undefined) {
        params.push(parsed.interestedCourseId);
        sets.push(`interested_course_id = $${params.length}`);
      }
      if (parsed.source !== undefined) {
        params.push(parsed.source);
        sets.push(`source = $${params.length}`);
      }
      if (parsed.notes !== undefined) {
        params.push(parsed.notes);
        sets.push(`notes = $${params.length}`);
      }
      if (parsed.status !== undefined) {
        params.push(parsed.status);
        sets.push(`status = $${params.length}::public.enquiry_status`);
      }

      if (sets.length > 0) {
        params.push(session.workspaceId, r1);
        await query(
          `UPDATE public.enquiries SET ${sets.join(", ")} WHERE workspace_id = $${params.length - 1} AND id = $${params.length}`,
          params
        );
      }

      const { rows } = await query<
        Record<string, unknown> & { c_id: string | null; c_name: string | null }
      >(
        `SELECT e.*, c.id AS c_id, c.name AS c_name
         FROM public.enquiries e
         LEFT JOIN public.courses c ON c.workspace_id = e.workspace_id AND c.id = e.interested_course_id
         WHERE e.workspace_id = $1 AND e.id = $2`,
        [session.workspaceId, r1]
      );
      const { c_id, c_name, ...rest } = rows[0];
      return jsonOk({
        enquiry: { ...rest, courses: c_id ? { id: c_id, name: c_name } : null },
      });
    }

    if (r0 === "enquiries" && r1 && r2 === "convert" && method === "POST") {
      const { session } = await requireApiSession(["admin", "staff"]);
      const body = await request.json();
      const parsed = convertEnquirySchema.parse(body);

      const { rows } = await query<{
        id: string;
        full_name: string;
        contact: string;
      }>(
        "SELECT id, full_name, contact FROM public.enquiries WHERE workspace_id = $1 AND id = $2",
        [session.workspaceId, r1]
      );
      if (!rows[0]) return jsonError("Enquiry not found", 404);

      const admission = await admitStudentTx({
        workspaceId: session.workspaceId,
        actorUserId: session.userId,
        admissionNo: parsed.admissionNo,
        fullName: rows[0].full_name,
        contact: rows[0].contact,
        batchId: parsed.batchId,
        guardianName: parsed.guardianName ?? null,
        guardianContact: parsed.guardianContact ?? null,
        admittedOn: parsed.admittedOn,
        feePaise: parsed.feePaise,
        dueDate: parsed.dueDate,
        feeLabel: parsed.feeLabel,
        enquiryId: r1,
      });

      return jsonOk({ admission }, 201);
    }

    // -----------------------------------------------------------------------
    // Courses
    // -----------------------------------------------------------------------
    if (r0 === "courses" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const [cRes, bRes] = await Promise.all([
          query<Record<string, unknown> & { id: string }>(
            "SELECT * FROM public.courses WHERE workspace_id = $1 ORDER BY name ASC",
            [session.workspaceId]
          ),
          query<{
            id: string;
            course_id: string;
            name: string;
            active: boolean;
            fee_paise: string | number;
          }>(
            "SELECT id, course_id, name, active, fee_paise::bigint AS fee_paise FROM public.batches WHERE workspace_id = $1",
            [session.workspaceId]
          ),
        ]);

        const courses = cRes.rows.map((c) => ({
          ...c,
          batches: bRes.rows
            .filter((b) => b.course_id === c.id)
            .map((b) => ({ ...b, fee_paise: Number(b.fee_paise) })),
        }));
        return jsonOk({ courses });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin"]);
        const body = await request.json();
        const parsed = createCourseSchema.parse(body);

        const { rows } = await query(
          `INSERT INTO public.courses (workspace_id, name, description, active)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [session.workspaceId, parsed.name, parsed.description, parsed.active]
        );
        return jsonOk({ course: rows[0] }, 201);
      }
    }

    if (r0 === "courses" && r1 && !r2 && method === "PATCH") {
      const { session } = await requireApiSession(["admin"]);
      const body = await request.json();
      const parsed = updateCourseSchema.parse(body);

      const sets: string[] = [];
      const params: unknown[] = [];
      if (parsed.name !== undefined) {
        params.push(parsed.name);
        sets.push(`name = $${params.length}`);
      }
      if (parsed.description !== undefined) {
        params.push(parsed.description);
        sets.push(`description = $${params.length}`);
      }
      if (parsed.active !== undefined) {
        params.push(parsed.active);
        sets.push(`active = $${params.length}`);
      }

      if (sets.length === 0) {
        const { rows } = await query(
          "SELECT * FROM public.courses WHERE workspace_id = $1 AND id = $2",
          [session.workspaceId, r1]
        );
        if (!rows[0]) return jsonError("Course not found", 404);
        return jsonOk({ course: rows[0] });
      }

      params.push(session.workspaceId, r1);
      const { rows } = await query(
        `UPDATE public.courses SET ${sets.join(", ")} WHERE workspace_id = $${params.length - 1} AND id = $${params.length} RETURNING *`,
        params
      );
      if (!rows[0]) return jsonError("Course not found", 404);
      return jsonOk({ course: rows[0] });
    }

    // -----------------------------------------------------------------------
    // Batches
    // -----------------------------------------------------------------------
    if (r0 === "batches" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const [bRes, eRes] = await Promise.all([
          query<
            Record<string, unknown> & {
              id: string;
              fee_paise: string | number;
              c_id: string;
              c_name: string;
            }
          >(
            `SELECT b.*, b.fee_paise::bigint AS fee_paise, c.id AS c_id, c.name AS c_name
             FROM public.batches b
             JOIN public.courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
             WHERE b.workspace_id = $1
             ORDER BY b.name ASC`,
            [session.workspaceId]
          ),
          query<{ id: string; batch_id: string; status: string }>(
            "SELECT id, batch_id, status FROM public.enrollments WHERE workspace_id = $1",
            [session.workspaceId]
          ),
        ]);

        const batches = bRes.rows.map(({ c_id, c_name, fee_paise, ...rest }) => ({
          ...rest,
          fee_paise: Number(fee_paise),
          courses: { id: c_id, name: c_name },
          enrollments: eRes.rows.filter((e) => e.batch_id === rest.id),
        }));
        return jsonOk({ batches });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin"]);
        const body = await request.json();
        const parsed = createBatchSchema.parse(body);

        const { rows } = await query<{ id: string }>(
          `INSERT INTO public.batches (workspace_id, course_id, name, schedule_text, fee_paise, active)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [
            session.workspaceId,
            parsed.courseId,
            parsed.name,
            parsed.scheduleText,
            parsed.feePaise,
            parsed.active,
          ]
        );

        const { rows: fullRows } = await query<
          Record<string, unknown> & {
            fee_paise: string | number;
            c_id: string;
            c_name: string;
          }
        >(
          `SELECT b.*, b.fee_paise::bigint AS fee_paise, c.id AS c_id, c.name AS c_name
           FROM public.batches b
           JOIN public.courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
           WHERE b.id = $1`,
          [rows[0].id]
        );
        const { c_id, c_name, fee_paise, ...rest } = fullRows[0];
        return jsonOk(
          {
            batch: {
              ...rest,
              fee_paise: Number(fee_paise),
              courses: { id: c_id, name: c_name },
            },
          },
          201
        );
      }
    }

    if (r0 === "batches" && r1 && !r2 && method === "PATCH") {
      const { session } = await requireApiSession(["admin"]);
      const body = await request.json();
      const parsed = updateBatchSchema.parse(body);

      const sets: string[] = [];
      const params: unknown[] = [];
      if (parsed.name !== undefined) {
        params.push(parsed.name);
        sets.push(`name = $${params.length}`);
      }
      if (parsed.scheduleText !== undefined) {
        params.push(parsed.scheduleText);
        sets.push(`schedule_text = $${params.length}`);
      }
      if (parsed.feePaise !== undefined) {
        params.push(parsed.feePaise);
        sets.push(`fee_paise = $${params.length}`);
      }
      if (parsed.active !== undefined) {
        params.push(parsed.active);
        sets.push(`active = $${params.length}`);
      }

      if (sets.length > 0) {
        params.push(session.workspaceId, r1);
        const res = await query(
          `UPDATE public.batches SET ${sets.join(", ")} WHERE workspace_id = $${params.length - 1} AND id = $${params.length} RETURNING id`,
          params
        );
        if (res.rowCount === 0) return jsonError("Batch not found", 404);
      }

      const { rows } = await query<
        Record<string, unknown> & {
          fee_paise: string | number;
          c_id: string;
          c_name: string;
        }
      >(
        `SELECT b.*, b.fee_paise::bigint AS fee_paise, c.id AS c_id, c.name AS c_name
         FROM public.batches b
         JOIN public.courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
         WHERE b.workspace_id = $1 AND b.id = $2`,
        [session.workspaceId, r1]
      );
      if (!rows[0]) return jsonError("Batch not found", 404);
      const { c_id, c_name, fee_paise, ...rest } = rows[0];
      return jsonOk({
        batch: {
          ...rest,
          fee_paise: Number(fee_paise),
          courses: { id: c_id, name: c_name },
        },
      });
    }

    // -----------------------------------------------------------------------
    // Students
    // -----------------------------------------------------------------------
    if (r0 === "students" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const { searchParams } = new URL(request.url);
        const q = searchParams.get("q")?.trim();
        const batchId = searchParams.get("batchId");
        const activeParam = searchParams.get("active");

        let sql = `
          SELECT id, workspace_id, admission_no, full_name, contact, guardian_name,
                 guardian_contact, admitted_on::text AS admitted_on, active,
                 created_at::text AS created_at, updated_at::text AS updated_at
          FROM public.students
          WHERE workspace_id = $1
        `;
        const params: unknown[] = [session.workspaceId];

        if (activeParam === "true") sql += " AND active = true";
        if (activeParam === "false") sql += " AND active = false";
        if (q) {
          params.push(`%${q}%`);
          sql += ` AND (full_name ILIKE $${params.length} OR admission_no ILIKE $${params.length} OR contact ILIKE $${params.length})`;
        }
        sql += " ORDER BY created_at DESC";

        const [sRes, eRes] = await Promise.all([
          query<Record<string, unknown> & { id: string }>(sql, params),
          query<{
            id: string;
            student_id: string;
            batch_id: string;
            status: string;
            joined_on: string;
            b_id: string;
            b_name: string;
            c_id: string;
            c_name: string;
          }>(
            `SELECT e.id, e.student_id, e.batch_id, e.status, e.joined_on::text AS joined_on,
                    b.id AS b_id, b.name AS b_name, c.id AS c_id, c.name AS c_name
             FROM public.enrollments e
             JOIN public.batches b ON b.workspace_id = e.workspace_id AND b.id = e.batch_id
             JOIN public.courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
             WHERE e.workspace_id = $1`,
            [session.workspaceId]
          ),
        ]);

        let students = sRes.rows.map((s) => ({
          ...s,
          enrollments: eRes.rows
            .filter((e) => e.student_id === s.id)
            .map((e) => ({
              id: e.id,
              batch_id: e.batch_id,
              status: e.status,
              joined_on: e.joined_on,
              batches: {
                id: e.b_id,
                name: e.b_name,
                courses: { id: e.c_id, name: e.c_name },
              },
            })),
        }));

        if (batchId && batchId !== "all") {
          students = students.filter((s) =>
            s.enrollments.some(
              (e) => e.batch_id === batchId && e.status === "active"
            )
          );
        }

        return jsonOk({ students });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin", "staff"]);
        const body = await request.json();
        const parsed = directAdmissionSchema.parse(body);

        const admission = await admitStudentTx({
          workspaceId: session.workspaceId,
          actorUserId: session.userId,
          admissionNo: parsed.admissionNo,
          fullName: parsed.fullName,
          contact: parsed.contact,
          batchId: parsed.batchId,
          guardianName: parsed.guardianName ?? null,
          guardianContact: parsed.guardianContact ?? null,
          admittedOn: parsed.admittedOn,
          feePaise: parsed.feePaise,
          dueDate: parsed.dueDate,
          feeLabel: parsed.feeLabel,
        });

        return jsonOk({ admission }, 201);
      }
    }

    if (r0 === "students" && r1 && !r2) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const { rows: sRows } = await query<
          Record<string, unknown> & { id: string }
        >(
          `SELECT id, workspace_id, admission_no, full_name, contact, guardian_name,
                  guardian_contact, admitted_on::text AS admitted_on, active,
                  created_at::text AS created_at, updated_at::text AS updated_at
           FROM public.students
           WHERE workspace_id = $1 AND id = $2`,
          [session.workspaceId, r1]
        );
        if (!sRows[0]) return jsonError("Student not found", 404);

        const { rows: eRows } = await query<{
          id: string;
          batch_id: string;
          joined_on: string;
          left_on: string | null;
          status: string;
          b_id: string;
          b_name: string;
          schedule_text: string;
          c_id: string;
          c_name: string;
        }>(
          `SELECT e.id, e.batch_id, e.joined_on::text AS joined_on, e.left_on::text AS left_on, e.status,
                  b.id AS b_id, b.name AS b_name, b.schedule_text, c.id AS c_id, c.name AS c_name
           FROM public.enrollments e
           JOIN public.batches b ON b.workspace_id = e.workspace_id AND b.id = e.batch_id
           JOIN public.courses c ON c.workspace_id = b.workspace_id AND c.id = b.course_id
           WHERE e.workspace_id = $1 AND e.student_id = $2`,
          [session.workspaceId, r1]
        );

        const enrollments = eRows.map((e) => ({
          id: e.id,
          batch_id: e.batch_id,
          joined_on: e.joined_on,
          left_on: e.left_on,
          status: e.status,
          batches: {
            id: e.b_id,
            name: e.b_name,
            schedule_text: e.schedule_text,
            courses: { id: e.c_id, name: e.c_name },
          },
        }));

        const enrIds = enrollments.map((e) => e.id);
        const [fees, attRes] = await Promise.all([
          enrIds.length > 0
            ? listFeeBalances(session.workspaceId, { enrollmentIds: enrIds })
            : Promise.resolve([]),
          enrIds.length > 0
            ? query(
                `SELECT id, attendance_date::text AS attendance_date, status
                 FROM public.attendance
                 WHERE workspace_id = $1 AND enrollment_id = ANY($2::uuid[])
                 ORDER BY attendance_date DESC LIMIT 30`,
                [session.workspaceId, enrIds]
              )
            : Promise.resolve({ rows: [] }),
        ]);

        return jsonOk({
          student: { ...sRows[0], enrollments },
          fees,
          attendance: attRes.rows,
        });
      }

      if (method === "PATCH") {
        const { session } = await requireApiSession(["admin", "staff"]);
        const body = await request.json();
        const parsed = updateStudentSchema.parse(body);

        if (parsed.active !== undefined && session.role !== "admin") {
          return jsonError(
            "Insufficient permissions: admin role required to archive or restore students",
            403
          );
        }

        const sets: string[] = [];
        const params: unknown[] = [];
        if (parsed.fullName !== undefined) {
          params.push(parsed.fullName);
          sets.push(`full_name = $${params.length}`);
        }
        if (parsed.contact !== undefined) {
          params.push(parsed.contact);
          sets.push(`contact = $${params.length}`);
        }
        if (parsed.guardianName !== undefined) {
          params.push(parsed.guardianName);
          sets.push(`guardian_name = $${params.length}`);
        }
        if (parsed.guardianContact !== undefined) {
          params.push(parsed.guardianContact);
          sets.push(`guardian_contact = $${params.length}`);
        }
        if (parsed.active !== undefined) {
          params.push(parsed.active);
          sets.push(`active = $${params.length}`);
        }

        if (sets.length === 0) {
          const { rows } = await query(
            "SELECT * FROM public.students WHERE workspace_id = $1 AND id = $2",
            [session.workspaceId, r1]
          );
          if (!rows[0]) return jsonError("Student not found", 404);
          return jsonOk({ student: rows[0] });
        }

        params.push(session.workspaceId, r1);
        const { rows } = await query(
          `UPDATE public.students SET ${sets.join(", ")} WHERE workspace_id = $${params.length - 1} AND id = $${params.length} RETURNING *`,
          params
        );
        if (!rows[0]) return jsonError("Student not found", 404);
        return jsonOk({ student: rows[0] });
      }
    }

    // -----------------------------------------------------------------------
    // Attendance
    // -----------------------------------------------------------------------
    if (r0 === "attendance" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const { searchParams } = new URL(request.url);
        const batchId = searchParams.get("batchId");
        const date = searchParams.get("date") || getTodayIST();
        if (!batchId) {
          return jsonError("batchId query parameter is required", 400);
        }

        const { rows: eligible } = await query<{
          id: string;
          student_id: string;
          admission_no: string;
          full_name: string;
        }>(
          `SELECT e.id, e.student_id, s.admission_no, s.full_name
           FROM public.enrollments e
           JOIN public.students s ON s.workspace_id = e.workspace_id AND s.id = e.student_id
           WHERE e.workspace_id = $1 AND e.batch_id = $2 AND e.joined_on <= $3::date
             AND (e.left_on IS NULL OR e.left_on >= $3::date)
             AND (e.status = 'active' OR e.left_on IS NOT NULL)
           ORDER BY e.joined_on ASC`,
          [session.workspaceId, batchId, date]
        );

        const eligibleIds = eligible.map((e) => e.id);
        const [marksRes, histRes] = await Promise.all([
          eligibleIds.length > 0
            ? query<{
                enrollment_id: string;
                status: "present" | "absent" | "late" | "leave";
                updated_at: string;
              }>(
                `SELECT enrollment_id, status, updated_at::text AS updated_at
                 FROM public.attendance
                 WHERE workspace_id = $1 AND attendance_date = $2::date
                   AND enrollment_id = ANY($3::uuid[])`,
                [session.workspaceId, date, eligibleIds]
              )
            : Promise.resolve({ rows: [] }),
          eligibleIds.length > 0
            ? query<{
                attendance_date: string;
                status: "present" | "absent" | "late" | "leave";
              }>(
                `SELECT attendance_date::text AS attendance_date, status
                 FROM public.attendance
                 WHERE workspace_id = $1 AND enrollment_id = ANY($2::uuid[])
                 ORDER BY attendance_date DESC LIMIT 200`,
                [session.workspaceId, eligibleIds]
              )
            : Promise.resolve({ rows: [] }),
        ]);

        const markMap = new Map(
          marksRes.rows.map((m) => [m.enrollment_id, m])
        );

        const roster = eligible.map((e) => {
          const existing = markMap.get(e.id);
          return {
            enrollmentId: e.id,
            studentId: e.student_id,
            admissionNo: e.admission_no,
            fullName: e.full_name,
            status: existing?.status ?? null,
            updatedAt: existing?.updated_at ?? null,
          };
        });

        const counts = { present: 0, absent: 0, late: 0, leave: 0 };
        let unmarked = 0;
        for (const r of roster) {
          if (!r.status) unmarked++;
          else counts[r.status]++;
        }

        const byDate = new Map<
          string,
          { present: number; absent: number; late: number; leave: number }
        >();
        for (const row of histRes.rows) {
          const bucket = byDate.get(row.attendance_date) ?? {
            present: 0,
            absent: 0,
            late: 0,
            leave: 0,
          };
          bucket[row.status]++;
          byDate.set(row.attendance_date, bucket);
        }

        const history = Array.from(byDate.entries())
          .slice(0, 10)
          .map(([d, c]) => ({
            date: d,
            ...c,
            ratePercent: calculateAttendanceRate(c),
          }));

        return jsonOk({
          batchId,
          date,
          roster,
          summary: {
            ...counts,
            unmarked,
            eligibleTotal: roster.length,
            ratePercent: calculateAttendanceRate(counts),
          },
          history,
        });
      }

      if (method === "PUT") {
        const { session } = await requireApiSession(["admin", "staff"]);
        const body = await request.json();
        const parsed = saveAttendanceSchema.parse(body);

        const result = await saveAttendanceTx({
          workspaceId: session.workspaceId,
          actorUserId: session.userId,
          batchId: parsed.batchId,
          attendanceDate: parsed.attendanceDate,
          records: parsed.records,
        });

        return jsonOk({ result });
      }
    }

    // -----------------------------------------------------------------------
    // Fees & Payments
    // -----------------------------------------------------------------------
    if (r0 === "fees" && !r1 && method === "GET") {
      const { session } = await requireApiSession();
      const { searchParams } = new URL(request.url);
      const status = searchParams.get("status");
      const q = searchParams.get("q")?.trim().toLowerCase();

      const [balances, stuRes, batRes, payRes] = await Promise.all([
        listFeeBalances(session.workspaceId),
        query<{
          id: string;
          admission_no: string;
          full_name: string;
          contact: string;
        }>(
          "SELECT id, admission_no, full_name, contact FROM public.students WHERE workspace_id = $1",
          [session.workspaceId]
        ),
        query<{ id: string; name: string }>(
          "SELECT id, name FROM public.batches WHERE workspace_id = $1",
          [session.workspaceId]
        ),
        query<
          Record<string, unknown> & {
            obligation_id: string;
            amount_paise: string | number;
          }
        >(
          `SELECT id, workspace_id, obligation_id, amount_paise::bigint AS amount_paise,
                  paid_at::text AS paid_at, method, reference, status, void_reason
           FROM public.payments
           WHERE workspace_id = $1
           ORDER BY paid_at DESC LIMIT 100`,
          [session.workspaceId]
        ),
      ]);

      const studentMap = new Map(stuRes.rows.map((s) => [s.id, s]));
      const batchMap = new Map(batRes.rows.map((b) => [b.id, b]));

      const allFees = balances.map((row) => {
        const student = studentMap.get(row.student_id);
        const batch = batchMap.get(row.batch_id);
        return {
          ...row,
          studentName: student?.full_name ?? "Unknown",
          admissionNo: student?.admission_no ?? "",
          contact: student?.contact ?? "",
          batchName: batch?.name ?? "Unknown",
        };
      });

      const obligationMeta = new Map(
        allFees.map((f) => [
          f.obligation_id,
          {
            studentName: f.studentName,
            admissionNo: f.admissionNo,
            batchName: f.batchName,
          },
        ])
      );

      let fees = allFees;
      if (status === "overdue") {
        fees = fees.filter((f) => f.overdue);
      } else if (status && status !== "all") {
        fees = fees.filter((f) => f.payment_status === status);
      }

      if (q) {
        fees = fees.filter(
          (f) =>
            f.studentName.toLowerCase().includes(q) ||
            f.admissionNo.toLowerCase().includes(q) ||
            f.batchName.toLowerCase().includes(q)
        );
      }

      const payments = payRes.rows.map((p) => {
        const meta = obligationMeta.get(p.obligation_id);
        return {
          ...p,
          amount_paise: Number(p.amount_paise),
          studentName: meta?.studentName ?? "",
          admissionNo: meta?.admissionNo ?? "",
          batchName: meta?.batchName ?? "",
        };
      });

      return jsonOk({ fees, payments });
    }

    if (r0 === "payments" && !r1 && method === "POST") {
      const { session } = await requireApiSession(["admin", "staff"]);
      const body = await request.json();
      const parsed = recordPaymentSchema.parse(body);

      const payment = await recordPaymentTx({
        workspaceId: session.workspaceId,
        actorUserId: session.userId,
        obligationId: parsed.obligationId,
        amountPaise: parsed.amountPaise,
        method: parsed.method,
        reference: parsed.reference,
        idempotencyKey: parsed.idempotencyKey,
      });

      return jsonOk({ payment }, 201);
    }

    if (r0 === "payments" && r1 && r2 === "void" && method === "POST") {
      const { session } = await requireApiSession(["admin"]);
      const body = await request.json();
      const parsed = voidPaymentSchema.parse(body);

      const voided = await voidPaymentTx({
        workspaceId: session.workspaceId,
        actorUserId: session.userId,
        paymentId: r1,
        reason: parsed.reason,
      });

      return jsonOk({ voided });
    }

    // -----------------------------------------------------------------------
    // Reports
    // -----------------------------------------------------------------------
    if (r0 === "reports" && !r1 && method === "GET") {
      const { session } = await requireApiSession();
      const { searchParams } = new URL(request.url);
      const from = searchParams.get("from") || getMonthStartIST();
      const to = searchParams.get("to") || getTodayIST();
      const batchId = searchParams.get("batchId") || "all";

      const [payRes, attRes, batRes] = await Promise.all([
        query<{
          amount_paise: string | number;
          ist_date: string;
          batch_id: string;
        }>(
          `SELECT p.amount_paise::bigint AS amount_paise,
                  (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date::text AS ist_date,
                  e.batch_id
           FROM public.payments p
           JOIN public.fee_obligations fo ON fo.workspace_id = p.workspace_id AND fo.id = p.obligation_id
           JOIN public.enrollments e ON e.workspace_id = fo.workspace_id AND e.id = fo.enrollment_id
           WHERE p.workspace_id = $1
             AND p.status = 'posted'
             AND (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date >= $2::date
             AND (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date <= $3::date
           ORDER BY p.paid_at ASC`,
          [session.workspaceId, from, to]
        ),
        query<{
          attendance_date: string;
          status: "present" | "absent" | "late" | "leave";
          batch_id: string;
        }>(
          `SELECT a.attendance_date::text AS attendance_date, a.status, e.batch_id
           FROM public.attendance a
           JOIN public.enrollments e ON e.workspace_id = a.workspace_id AND e.id = a.enrollment_id
           WHERE a.workspace_id = $1
             AND a.attendance_date >= $2::date
             AND a.attendance_date <= $3::date
           ORDER BY a.attendance_date ASC`,
          [session.workspaceId, from, to]
        ),
        query<{ id: string; name: string }>(
          "SELECT id, name FROM public.batches WHERE workspace_id = $1 ORDER BY name ASC",
          [session.workspaceId]
        ),
      ]);

      const collectionsByDate = new Map<string, number>();
      let totalCollectionsPaise = 0;
      let paymentCount = 0;

      for (const p of payRes.rows) {
        if (batchId !== "all" && p.batch_id !== batchId) continue;
        const amt = Number(p.amount_paise);
        collectionsByDate.set(
          p.ist_date,
          (collectionsByDate.get(p.ist_date) ?? 0) + amt
        );
        totalCollectionsPaise += amt;
        paymentCount++;
      }

      const attByDate = new Map<
        string,
        { present: number; absent: number; late: number; leave: number }
      >();
      const totalCounts = { present: 0, absent: 0, late: 0, leave: 0 };

      for (const a of attRes.rows) {
        if (batchId !== "all" && a.batch_id !== batchId) continue;
        const bucket = attByDate.get(a.attendance_date) ?? {
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
        };
        bucket[a.status]++;
        totalCounts[a.status]++;
        attByDate.set(a.attendance_date, bucket);
      }

      return jsonOk({
        from,
        to,
        batchId,
        batches: batRes.rows,
        summary: {
          totalCollectionsPaise,
          paymentCount,
          attendanceCounts: totalCounts,
          attendanceRatePercent: calculateAttendanceRate(totalCounts),
        },
        collectionsSeries: Array.from(collectionsByDate.entries()).map(
          ([date, amountPaise]) => ({
            date,
            amountPaise,
            amountRupees: Math.round(amountPaise / 100),
          })
        ),
        attendanceSeries: Array.from(attByDate.entries()).map(
          ([date, counts]) => ({
            date,
            ...counts,
            ratePercent: calculateAttendanceRate(counts),
          })
        ),
      });
    }

    // -----------------------------------------------------------------------
    // AI Assistant
    // -----------------------------------------------------------------------
    if (r0 === "ai" && r1 === "ask" && method === "POST") {
      const { session } = await requireApiSession();
      const rl = checkRateLimit(`ai:${session.userId}`, 20, 60 * 1000);
      if (!rl.allowed) {
        return NextResponse.json(
          {
            error: `AI rate limit reached. Please wait ${rl.retryAfterSeconds}s before asking another question.`,
          },
          {
            status: 429,
            headers: { "Retry-After": String(rl.retryAfterSeconds) },
          }
        );
      }

      const body = await request.json();
      const { question } = askSchema.parse(body);

      const classification = await classifyIntent(question);
      if (!classification.ok) {
        return jsonError(
          `AI provider (${classification.provider}) is unavailable: ${classification.error}. Core dashboard operations remain available.`,
          503
        );
      }

      const result = await executeIntentQuery(
        session.workspaceId,
        classification.intent
      );

      return jsonOk({
        question,
        intent: classification.intent.intent,
        filters: classification.intent.filters,
        provider: classification.provider,
        model: classification.model,
        latencyMs: classification.latencyMs,
        ...result,
      });
    }

    return jsonError("API endpoint not found", 404);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ route?: string[] }> }
) {
  const { route = [] } = await context.params;
  return dispatch(request, "GET", route);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ route?: string[] }> }
) {
  const { route = [] } = await context.params;
  return dispatch(request, "POST", route);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ route?: string[] }> }
) {
  const { route = [] } = await context.params;
  return dispatch(request, "PATCH", route);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ route?: string[] }> }
) {
  const { route = [] } = await context.params;
  return dispatch(request, "PUT", route);
}
