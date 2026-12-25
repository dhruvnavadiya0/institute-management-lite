import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  requireApiSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { handleApiError, jsonError, jsonOk } from "@/lib/api/responses";
import { DbError, getStore, mutateStore, verifyPassword } from "@/lib/db/store";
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
      const body = await request.json();
      const { email, password } = loginSchema.parse(body);
      const db = getStore();
      const user = db.users.find(
        (u) => u.email.toLowerCase() === email.toLowerCase()
      );
      if (!user || !verifyPassword(password, user.password_hash)) {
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
      const db = getStore();
      const metrics = getDashboardMetricsQuery(session.workspaceId);

      const courseMap = new Map(
        db.courses
          .filter((c) => c.workspace_id === session.workspaceId)
          .map((c) => [c.id, c.name])
      );
      const studentMap = new Map(
        db.students
          .filter((s) => s.workspace_id === session.workspaceId)
          .map((s) => [s.id, s])
      );
      const batchMap = new Map(
        db.batches
          .filter((b) => b.workspace_id === session.workspaceId)
          .map((b) => [b.id, b])
      );

      const openEnquiries = db.enquiries
        .filter(
          (eq) =>
            eq.workspace_id === session.workspaceId &&
            (eq.status === "new" ||
              eq.status === "contacted" ||
              eq.status === "interested")
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 6)
        .map((eq) => ({
          id: eq.id,
          full_name: eq.full_name,
          contact: eq.contact,
          status: eq.status,
          source: eq.source,
          created_at: eq.created_at,
          courses: eq.interested_course_id
            ? { name: courseMap.get(eq.interested_course_id) ?? "General" }
            : null,
        }));

      const dueList = listFeeBalances(session.workspaceId, {
        onlyOutstanding: true,
      })
        .slice(0, 8)
        .map((d) => ({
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
        const q = searchParams.get("q")?.trim().toLowerCase();

        const db = getStore();
        const courseMap = new Map(
          db.courses
            .filter((c) => c.workspace_id === session.workspaceId)
            .map((c) => [c.id, c])
        );

        let items = db.enquiries.filter(
          (e) => e.workspace_id === session.workspaceId
        );
        if (status && status !== "all") {
          items = items.filter((e) => e.status === status);
        }
        if (q) {
          items = items.filter(
            (e) =>
              e.full_name.toLowerCase().includes(q) ||
              e.contact.toLowerCase().includes(q)
          );
        }
        items.sort((a, b) => b.created_at.localeCompare(a.created_at));

        return jsonOk({
          enquiries: items.map((e) => {
            const c = e.interested_course_id
              ? courseMap.get(e.interested_course_id)
              : null;
            return {
              ...e,
              courses: c ? { id: c.id, name: c.name } : null,
            };
          }),
        });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin", "staff"]);
        const body = await request.json();
        const parsed = createEnquirySchema.parse(body);
        const now = new Date().toISOString();

        const created = mutateStore((db) => {
          const item = {
            id: crypto.randomUUID(),
            workspace_id: session.workspaceId,
            full_name: parsed.fullName,
            contact: parsed.contact,
            interested_course_id: parsed.interestedCourseId ?? null,
            source: parsed.source,
            notes: parsed.notes,
            status: "new" as const,
            converted_student_id: null,
            created_at: now,
            updated_at: now,
          };
          db.enquiries.push(item);
          const c = item.interested_course_id
            ? db.courses.find(
                (x) =>
                  x.workspace_id === session.workspaceId &&
                  x.id === item.interested_course_id
              )
            : null;
          return { ...item, courses: c ? { id: c.id, name: c.name } : null };
        });

        return jsonOk({ enquiry: created }, 201);
      }
    }

    if (r0 === "enquiries" && r1 && !r2 && method === "PATCH") {
      const { session } = await requireApiSession(["admin", "staff"]);
      const body = await request.json();
      const parsed = updateEnquirySchema.parse(body);
      const now = new Date().toISOString();

      const updated = mutateStore((db) => {
        const enq = db.enquiries.find(
          (e) => e.workspace_id === session.workspaceId && e.id === r1
        );
        if (!enq) return null;
        if (enq.status === "converted") {
          throw new DbError("Converted enquiry cannot be edited here", "23505");
        }
        if (parsed.fullName !== undefined) enq.full_name = parsed.fullName;
        if (parsed.contact !== undefined) enq.contact = parsed.contact;
        if (parsed.interestedCourseId !== undefined)
          enq.interested_course_id = parsed.interestedCourseId;
        if (parsed.source !== undefined) enq.source = parsed.source;
        if (parsed.notes !== undefined) enq.notes = parsed.notes;
        if (parsed.status !== undefined) enq.status = parsed.status;
        enq.updated_at = now;

        const c = enq.interested_course_id
          ? db.courses.find(
              (x) =>
                x.workspace_id === session.workspaceId &&
                x.id === enq.interested_course_id
            )
          : null;
        return { ...enq, courses: c ? { id: c.id, name: c.name } : null };
      });

      if (!updated) return jsonError("Enquiry not found", 404);
      return jsonOk({ enquiry: updated });
    }

    if (r0 === "enquiries" && r1 && r2 === "convert" && method === "POST") {
      const { session } = await requireApiSession(["admin", "staff"]);
      const body = await request.json();
      const parsed = convertEnquirySchema.parse(body);
      const db = getStore();
      const enq = db.enquiries.find(
        (e) => e.workspace_id === session.workspaceId && e.id === r1
      );
      if (!enq) return jsonError("Enquiry not found", 404);

      const admission = admitStudentTx({
        workspaceId: session.workspaceId,
        actorUserId: session.userId,
        admissionNo: parsed.admissionNo,
        fullName: enq.full_name,
        contact: enq.contact,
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
        const db = getStore();
        const courses = db.courses
          .filter((c) => c.workspace_id === session.workspaceId)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((c) => ({
            ...c,
            batches: db.batches
              .filter(
                (b) =>
                  b.workspace_id === session.workspaceId && b.course_id === c.id
              )
              .map((b) => ({
                id: b.id,
                name: b.name,
                active: b.active,
                fee_paise: b.fee_paise,
              })),
          }));
        return jsonOk({ courses });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin"]);
        const body = await request.json();
        const parsed = createCourseSchema.parse(body);
        const now = new Date().toISOString();

        const course = mutateStore((db) => {
          const dup = db.courses.some(
            (c) =>
              c.workspace_id === session.workspaceId &&
              c.name.toLowerCase() === parsed.name.toLowerCase()
          );
          if (dup) {
            throw new DbError("Course name already exists in workspace", "23505");
          }
          const created = {
            id: crypto.randomUUID(),
            workspace_id: session.workspaceId,
            name: parsed.name,
            description: parsed.description,
            active: parsed.active,
            created_at: now,
            updated_at: now,
          };
          db.courses.push(created);
          return created;
        });

        return jsonOk({ course }, 201);
      }
    }

    if (r0 === "courses" && r1 && !r2 && method === "PATCH") {
      const { session } = await requireApiSession(["admin"]);
      const body = await request.json();
      const parsed = updateCourseSchema.parse(body);
      const now = new Date().toISOString();

      const updated = mutateStore((db) => {
        const c = db.courses.find(
          (x) => x.workspace_id === session.workspaceId && x.id === r1
        );
        if (!c) return null;
        if (parsed.name !== undefined) {
          const dup = db.courses.some(
            (x) =>
              x.workspace_id === session.workspaceId &&
              x.id !== r1 &&
              x.name.toLowerCase() === parsed.name!.toLowerCase()
          );
          if (dup) {
            throw new DbError("Course name already exists in workspace", "23505");
          }
          c.name = parsed.name;
        }
        if (parsed.description !== undefined) c.description = parsed.description;
        if (parsed.active !== undefined) c.active = parsed.active;
        c.updated_at = now;
        return c;
      });

      if (!updated) return jsonError("Course not found", 404);
      return jsonOk({ course: updated });
    }

    // -----------------------------------------------------------------------
    // Batches
    // -----------------------------------------------------------------------
    if (r0 === "batches" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const db = getStore();
        const courseMap = new Map(
          db.courses
            .filter((c) => c.workspace_id === session.workspaceId)
            .map((c) => [c.id, c])
        );
        const batches = db.batches
          .filter((b) => b.workspace_id === session.workspaceId)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((b) => {
            const c = courseMap.get(b.course_id);
            return {
              ...b,
              courses: c ? { id: c.id, name: c.name } : null,
              enrollments: db.enrollments
                .filter(
                  (e) =>
                    e.workspace_id === session.workspaceId && e.batch_id === b.id
                )
                .map((e) => ({ id: e.id, status: e.status })),
            };
          });
        return jsonOk({ batches });
      }

      if (method === "POST") {
        const { session } = await requireApiSession(["admin"]);
        const body = await request.json();
        const parsed = createBatchSchema.parse(body);
        const now = new Date().toISOString();

        const batch = mutateStore((db) => {
          const course = db.courses.find(
            (c) =>
              c.workspace_id === session.workspaceId && c.id === parsed.courseId
          );
          if (!course) {
            throw new DbError("Course not found in workspace", "23503");
          }
          const dup = db.batches.some(
            (b) =>
              b.workspace_id === session.workspaceId &&
              b.course_id === parsed.courseId &&
              b.name.toLowerCase() === parsed.name.toLowerCase()
          );
          if (dup) {
            throw new DbError(
              "Batch name already exists for this course",
              "23505"
            );
          }
          const created = {
            id: crypto.randomUUID(),
            workspace_id: session.workspaceId,
            course_id: parsed.courseId,
            name: parsed.name,
            schedule_text: parsed.scheduleText,
            fee_paise: parsed.feePaise,
            active: parsed.active,
            created_at: now,
            updated_at: now,
          };
          db.batches.push(created);
          return { ...created, courses: { id: course.id, name: course.name } };
        });

        return jsonOk({ batch }, 201);
      }
    }

    if (r0 === "batches" && r1 && !r2 && method === "PATCH") {
      const { session } = await requireApiSession(["admin"]);
      const body = await request.json();
      const parsed = updateBatchSchema.parse(body);
      const now = new Date().toISOString();

      const updated = mutateStore((db) => {
        const b = db.batches.find(
          (x) => x.workspace_id === session.workspaceId && x.id === r1
        );
        if (!b) return null;
        if (parsed.name !== undefined) {
          const dup = db.batches.some(
            (x) =>
              x.workspace_id === session.workspaceId &&
              x.course_id === b.course_id &&
              x.id !== r1 &&
              x.name.toLowerCase() === parsed.name!.toLowerCase()
          );
          if (dup) {
            throw new DbError(
              "Batch name already exists for this course",
              "23505"
            );
          }
          b.name = parsed.name;
        }
        if (parsed.scheduleText !== undefined)
          b.schedule_text = parsed.scheduleText;
        if (parsed.feePaise !== undefined) b.fee_paise = parsed.feePaise;
        if (parsed.active !== undefined) b.active = parsed.active;
        b.updated_at = now;
        const c = db.courses.find(
          (x) => x.workspace_id === session.workspaceId && x.id === b.course_id
        );
        return { ...b, courses: c ? { id: c.id, name: c.name } : null };
      });

      if (!updated) return jsonError("Batch not found", 404);
      return jsonOk({ batch: updated });
    }

    // -----------------------------------------------------------------------
    // Students
    // -----------------------------------------------------------------------
    if (r0 === "students" && !r1) {
      if (method === "GET") {
        const { session } = await requireApiSession();
        const { searchParams } = new URL(request.url);
        const q = searchParams.get("q")?.trim().toLowerCase();
        const batchId = searchParams.get("batchId");
        const activeParam = searchParams.get("active");

        const db = getStore();
        const courseMap = new Map(
          db.courses
            .filter((c) => c.workspace_id === session.workspaceId)
            .map((c) => [c.id, c])
        );
        const batchMap = new Map(
          db.batches
            .filter((b) => b.workspace_id === session.workspaceId)
            .map((b) => [b.id, b])
        );

        let items = db.students.filter(
          (s) => s.workspace_id === session.workspaceId
        );
        if (activeParam === "true") items = items.filter((s) => s.active);
        if (activeParam === "false") items = items.filter((s) => !s.active);
        if (q) {
          items = items.filter(
            (s) =>
              s.full_name.toLowerCase().includes(q) ||
              s.admission_no.toLowerCase().includes(q) ||
              s.contact.toLowerCase().includes(q)
          );
        }
        items.sort((a, b) => b.created_at.localeCompare(a.created_at));

        let students = items.map((s) => ({
          ...s,
          enrollments: db.enrollments
            .filter(
              (e) =>
                e.workspace_id === session.workspaceId && e.student_id === s.id
            )
            .map((e) => {
              const b = batchMap.get(e.batch_id);
              const c = b ? courseMap.get(b.course_id) : null;
              return {
                id: e.id,
                batch_id: e.batch_id,
                status: e.status,
                joined_on: e.joined_on,
                batches: b
                  ? {
                      id: b.id,
                      name: b.name,
                      courses: c ? { id: c.id, name: c.name } : null,
                    }
                  : null,
              };
            }),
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

        const admission = admitStudentTx({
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
        const db = getStore();
        const student = db.students.find(
          (s) => s.workspace_id === session.workspaceId && s.id === r1
        );
        if (!student) return jsonError("Student not found", 404);

        const enrollments = db.enrollments
          .filter(
            (e) =>
              e.workspace_id === session.workspaceId &&
              e.student_id === student.id
          )
          .map((e) => {
            const b = db.batches.find(
              (x) =>
                x.workspace_id === session.workspaceId && x.id === e.batch_id
            );
            const c = b
              ? db.courses.find(
                  (x) =>
                    x.workspace_id === session.workspaceId &&
                    x.id === b.course_id
                )
              : null;
            return {
              id: e.id,
              batch_id: e.batch_id,
              joined_on: e.joined_on,
              left_on: e.left_on,
              status: e.status,
              batches: b
                ? {
                    id: b.id,
                    name: b.name,
                    schedule_text: b.schedule_text,
                    courses: c ? { id: c.id, name: c.name } : null,
                  }
                : null,
            };
          });

        const enrIds = new Set(enrollments.map((e) => e.id));
        const fees =
          enrIds.size > 0
            ? listFeeBalances(session.workspaceId, {
                enrollmentIds: Array.from(enrIds),
              })
            : [];

        const attendance = db.attendance
          .filter(
            (a) =>
              a.workspace_id === session.workspaceId &&
              enrIds.has(a.enrollment_id)
          )
          .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
          .slice(0, 30);

        return jsonOk({
          student: { ...student, enrollments },
          fees,
          attendance,
        });
      }

      if (method === "PATCH") {
        const { session } = await requireApiSession(["admin", "staff"]);
        const body = await request.json();
        const parsed = updateStudentSchema.parse(body);
        const now = new Date().toISOString();

        const updated = mutateStore((db) => {
          const s = db.students.find(
            (x) => x.workspace_id === session.workspaceId && x.id === r1
          );
          if (!s) return null;
          if (parsed.fullName !== undefined) s.full_name = parsed.fullName;
          if (parsed.contact !== undefined) s.contact = parsed.contact;
          if (parsed.guardianName !== undefined)
            s.guardian_name = parsed.guardianName;
          if (parsed.guardianContact !== undefined)
            s.guardian_contact = parsed.guardianContact;
          if (parsed.active !== undefined) s.active = parsed.active;
          s.updated_at = now;
          return s;
        });

        if (!updated) return jsonError("Student not found", 404);
        return jsonOk({ student: updated });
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

        const db = getStore();
        const studentMap = new Map(
          db.students
            .filter((s) => s.workspace_id === session.workspaceId)
            .map((s) => [s.id, s])
        );

        const eligible = db.enrollments
          .filter(
            (e) =>
              e.workspace_id === session.workspaceId &&
              e.batch_id === batchId &&
              e.joined_on <= date &&
              (e.left_on === null || e.left_on >= date) &&
              (e.status === "active" || e.left_on !== null)
          )
          .sort((a, b) => a.joined_on.localeCompare(b.joined_on));

        const eligibleIds = new Set(eligible.map((e) => e.id));
        const markMap = new Map(
          db.attendance
            .filter(
              (a) =>
                a.workspace_id === session.workspaceId &&
                a.attendance_date === date &&
                eligibleIds.has(a.enrollment_id)
            )
            .map((a) => [a.enrollment_id, a])
        );

        const roster = eligible.map((e) => {
          const st = studentMap.get(e.student_id);
          const existing = markMap.get(e.id);
          return {
            enrollmentId: e.id,
            studentId: e.student_id,
            admissionNo: st?.admission_no ?? "",
            fullName: st?.full_name ?? "Unknown",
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

        const historyRows = db.attendance
          .filter(
            (a) =>
              a.workspace_id === session.workspaceId &&
              eligibleIds.has(a.enrollment_id)
          )
          .sort((a, b) => b.attendance_date.localeCompare(a.attendance_date))
          .slice(0, 200);

        const byDate = new Map<
          string,
          { present: number; absent: number; late: number; leave: number }
        >();
        for (const row of historyRows) {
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

        const result = saveAttendanceTx({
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

      const db = getStore();
      const balances = listFeeBalances(session.workspaceId);
      const studentMap = new Map(
        db.students
          .filter((s) => s.workspace_id === session.workspaceId)
          .map((s) => [s.id, s])
      );
      const batchMap = new Map(
        db.batches
          .filter((b) => b.workspace_id === session.workspaceId)
          .map((b) => [b.id, b])
      );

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

      const payments = db.payments
        .filter((p) => p.workspace_id === session.workspaceId)
        .sort((a, b) => b.paid_at.localeCompare(a.paid_at))
        .slice(0, 100)
        .map((p) => {
          const meta = obligationMeta.get(p.obligation_id);
          return {
            ...p,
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
    }

    if (r0 === "payments" && r1 && r2 === "void" && method === "POST") {
      const { session } = await requireApiSession(["admin"]);
      const body = await request.json();
      const parsed = voidPaymentSchema.parse(body);

      const voided = voidPaymentTx({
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

      const db = getStore();
      const obMap = new Map(
        db.fee_obligations
          .filter((o) => o.workspace_id === session.workspaceId)
          .map((o) => [o.id, o])
      );
      const enrMap = new Map(
        db.enrollments
          .filter((e) => e.workspace_id === session.workspaceId)
          .map((e) => [e.id, e])
      );

      const batches = db.batches
        .filter((b) => b.workspace_id === session.workspaceId)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((b) => ({ id: b.id, name: b.name }));

      const collectionsByDate = new Map<string, number>();
      let totalCollectionsPaise = 0;
      let paymentCount = 0;

      const sortedPayments = db.payments
        .filter(
          (p) => p.workspace_id === session.workspaceId && p.status === "posted"
        )
        .sort((a, b) => a.paid_at.localeCompare(b.paid_at));

      for (const p of sortedPayments) {
        const ob = obMap.get(p.obligation_id);
        const enr = ob ? enrMap.get(ob.enrollment_id) : undefined;
        if (batchId !== "all" && enr?.batch_id !== batchId) continue;

        const istDate = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(p.paid_at));
        if (istDate < from || istDate > to) continue;

        collectionsByDate.set(
          istDate,
          (collectionsByDate.get(istDate) ?? 0) + p.amount_paise
        );
        totalCollectionsPaise += p.amount_paise;
        paymentCount++;
      }

      const attByDate = new Map<
        string,
        { present: number; absent: number; late: number; leave: number }
      >();
      const totalCounts = { present: 0, absent: 0, late: 0, leave: 0 };

      const sortedAtt = db.attendance
        .filter(
          (a) =>
            a.workspace_id === session.workspaceId &&
            a.attendance_date >= from &&
            a.attendance_date <= to
        )
        .sort((a, b) => a.attendance_date.localeCompare(b.attendance_date));

      for (const a of sortedAtt) {
        const enr = enrMap.get(a.enrollment_id);
        if (batchId !== "all" && enr?.batch_id !== batchId) continue;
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
        batches,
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
      const body = await request.json();
      const { question } = askSchema.parse(body);

      const classification = await classifyIntent(question);
      if (!classification.ok) {
        return jsonError(
          `AI provider (${classification.provider}) is unavailable: ${classification.error}. Core dashboard operations remain available.`,
          503
        );
      }

      const result = executeIntentQuery(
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
