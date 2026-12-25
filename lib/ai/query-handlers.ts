import type { AiIntentPayload } from "@/lib/ai/intent-schema";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import {
  formatDateIN,
  formatINR,
  getMonthStartIST,
  getTodayIST,
} from "@/lib/utils";
import { query } from "@/lib/db/pool";
import { listFeeBalances } from "@/lib/db/domain";

export interface QueryResultPayload {
  answer: string;
  columns: string[];
  rows: Record<string, string | number>[];
  note?: string;
}

function resolvePeriodDates(filters: AiIntentPayload["filters"]): {
  from: string;
  to: string;
  label: string;
} {
  const today = getTodayIST();
  if (filters.fromDate && filters.toDate) {
    return {
      from: filters.fromDate,
      to: filters.toDate,
      label: `${formatDateIN(filters.fromDate)} to ${formatDateIN(filters.toDate)}`,
    };
  }
  if (filters.period === "today") {
    return { from: today, to: today, label: `today (${formatDateIN(today)})` };
  }
  if (filters.period === "this_week") {
    const d = new Date(`${today}T00:00:00+05:30`);
    d.setDate(d.getDate() - 6);
    const from = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    return {
      from,
      to: today,
      label: `last 7 days (${formatDateIN(from)} – ${formatDateIN(today)})`,
    };
  }
  const monthStart = getMonthStartIST();
  return {
    from: monthStart,
    to: today,
    label: `this month (${formatDateIN(monthStart)} – ${formatDateIN(today)})`,
  };
}

export async function executeIntentQuery(
  workspaceId: string,
  payload: AiIntentPayload
): Promise<QueryResultPayload> {
  const { intent, filters } = payload;

  switch (intent) {
    case "list_overdue_fees":
    case "list_outstanding_fees": {
      const onlyOverdue = intent === "list_overdue_fees";
      const [balances, stuRes, batRes] = await Promise.all([
        listFeeBalances(workspaceId, { onlyOutstanding: true }),
        query<{ id: string; full_name: string; admission_no: string }>(
          "SELECT id, full_name, admission_no FROM public.students WHERE workspace_id = $1",
          [workspaceId]
        ),
        query<{ id: string; name: string }>(
          "SELECT id, name FROM public.batches WHERE workspace_id = $1",
          [workspaceId]
        ),
      ]);

      const sMap = new Map(stuRes.rows.map((s) => [s.id, s]));
      const bMap = new Map(batRes.rows.map((b) => [b.id, b]));

      let items = balances.filter((r) => (onlyOverdue ? r.overdue : true));

      if (filters.batchName) {
        const needle = filters.batchName.toLowerCase();
        items = items.filter((r) =>
          (bMap.get(r.batch_id)?.name ?? "").toLowerCase().includes(needle)
        );
      }

      const totalPaise = items.reduce((acc, r) => acc + r.outstanding_paise, 0);

      const rows = items.slice(0, 25).map((r) => {
        const st = sMap.get(r.student_id);
        const bt = bMap.get(r.batch_id);
        return {
          Student: st?.full_name ?? "Unknown",
          "Admission No": st?.admission_no ?? "—",
          Batch: bt?.name ?? "—",
          "Due Date": formatDateIN(r.due_date),
          Outstanding: formatINR(r.outstanding_paise),
          Status: r.overdue ? "Overdue" : r.payment_status,
        };
      });

      return {
        answer:
          items.length === 0
            ? `No ${onlyOverdue ? "overdue" : "outstanding"} fees found.`
            : `Found ${items.length} ${onlyOverdue ? "overdue" : "outstanding"} fee obligation(s) totaling ${formatINR(totalPaise)}.`,
        columns: [
          "Student",
          "Admission No",
          "Batch",
          "Due Date",
          "Outstanding",
          "Status",
        ],
        rows,
      };
    }

    case "get_student_fee_balance": {
      const nameQuery = filters.studentName?.trim();
      if (!nameQuery) {
        return {
          answer: "Please specify which student's fee balance you want to check.",
          columns: [],
          rows: [],
        };
      }

      const { rows: matches } = await query<{
        id: string;
        full_name: string;
        admission_no: string;
      }>(
        `SELECT id, full_name, admission_no
         FROM public.students
         WHERE workspace_id = $1 AND full_name ILIKE $2
         LIMIT 10`,
        [workspaceId, `%${nameQuery}%`]
      );

      if (matches.length === 0) {
        return {
          answer: `No student matching "${nameQuery}" was found in this workspace.`,
          columns: [],
          rows: [],
        };
      }

      if (matches.length > 1) {
        return {
          answer: `Multiple students matched "${nameQuery}". Please specify one:`,
          columns: ["Student", "Admission No"],
          rows: matches.map((m) => ({
            Student: m.full_name,
            "Admission No": m.admission_no,
          })),
        };
      }

      const student = matches[0];
      const fees = await listFeeBalances(workspaceId, { studentId: student.id });
      const totalOutstanding = fees.reduce(
        (acc, f) => acc + f.outstanding_paise,
        0
      );

      return {
        answer: `${student.full_name} (${student.admission_no}) has a total outstanding balance of ${formatINR(totalOutstanding)}.`,
        columns: ["Label", "Due Date", "Agreed", "Paid", "Outstanding", "Status"],
        rows: fees.map((f) => ({
          Label: f.label,
          "Due Date": formatDateIN(f.due_date),
          Agreed: formatINR(f.amount_paise),
          Paid: formatINR(f.posted_paid_paise),
          Outstanding: formatINR(f.outstanding_paise),
          Status: f.overdue ? "Overdue" : f.payment_status,
        })),
      };
    }

    case "get_collections": {
      const { from, to, label } = resolvePeriodDates(filters);
      const { rows } = await query<{
        amount_paise: string | number;
        method: string;
        paid_at: string;
        reference: string;
      }>(
        `SELECT amount_paise::bigint AS amount_paise, method, paid_at::text AS paid_at, reference
         FROM public.payments
         WHERE workspace_id = $1
           AND status = 'posted'
           AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date >= $2::date
           AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date <= $3::date
         ORDER BY paid_at DESC`,
        [workspaceId, from, to]
      );

      const totalPaise = rows.reduce(
        (acc, p) => acc + Number(p.amount_paise),
        0
      );

      return {
        answer: `Posted collections for ${label} (Asia/Kolkata): ${formatINR(totalPaise)} across ${rows.length} payment(s). Voided payments are excluded.`,
        columns: ["Reference", "Date", "Method", "Amount"],
        rows: rows.slice(0, 20).map((p) => ({
          Reference: p.reference,
          Date: formatDateIN(p.paid_at),
          Method: p.method.toUpperCase(),
          Amount: formatINR(Number(p.amount_paise)),
        })),
      };
    }

    case "get_attendance_summary": {
      const { from, to, label } = resolvePeriodDates(filters);
      const { rows } = await query<{
        status: "present" | "absent" | "late" | "leave";
        cnt: string | number;
      }>(
        `SELECT status, COUNT(*)::int AS cnt
         FROM public.attendance
         WHERE workspace_id = $1 AND attendance_date >= $2::date AND attendance_date <= $3::date
         GROUP BY status`,
        [workspaceId, from, to]
      );

      const counts = { present: 0, absent: 0, late: 0, leave: 0 };
      for (const r of rows) {
        counts[r.status] = Number(r.cnt);
      }
      const rate = calculateAttendanceRate(counts);

      return {
        answer: `Attendance summary for ${label}: ${rate === null ? "No marked Present/Absent/Late records (rate: —)" : `${rate}% attendance rate`} (${counts.present} present, ${counts.late} late, ${counts.absent} absent, ${counts.leave} leave).`,
        columns: ["Metric", "Count"],
        rows: [
          { Metric: "Present", Count: counts.present },
          { Metric: "Late", Count: counts.late },
          { Metric: "Absent", Count: counts.absent },
          { Metric: "Leave (excluded from rate)", Count: counts.leave },
          { Metric: "Attendance Rate", Count: rate === null ? "—" : `${rate}%` },
        ],
      };
    }

    case "list_low_attendance": {
      const threshold = filters.thresholdPercent ?? 75;
      const { rows } = await query<{
        full_name: string;
        admission_no: string;
        batch_name: string;
        present: number;
        late: number;
        absent: number;
      }>(
        `SELECT s.full_name, s.admission_no, b.name AS batch_name,
                COUNT(*) FILTER (WHERE a.status = 'present')::int AS present,
                COUNT(*) FILTER (WHERE a.status = 'late')::int AS late,
                COUNT(*) FILTER (WHERE a.status = 'absent')::int AS absent
         FROM public.enrollments e
         JOIN public.students s ON s.workspace_id = e.workspace_id AND s.id = e.student_id
         JOIN public.batches b ON b.workspace_id = e.workspace_id AND b.id = e.batch_id
         JOIN public.attendance a ON a.workspace_id = e.workspace_id AND a.enrollment_id = e.id
         WHERE e.workspace_id = $1 AND e.status = 'active'
         GROUP BY e.id, s.full_name, s.admission_no, b.name`,
        [workspaceId]
      );

      const lowRows: Record<string, string | number>[] = [];
      for (const r of rows) {
        const rate = calculateAttendanceRate({
          present: r.present,
          late: r.late,
          absent: r.absent,
          leave: 0,
        });
        if (rate !== null && rate < threshold) {
          lowRows.push({
            Student: r.full_name,
            "Admission No": r.admission_no,
            Batch: r.batch_name,
            "Rate (%)": `${rate}%`,
            "P / L / A": `${r.present} / ${r.late} / ${r.absent}`,
          });
        }
      }

      return {
        answer:
          lowRows.length === 0
            ? `No active students have attendance below ${threshold}%.`
            : `Found ${lowRows.length} active enrollment(s) with attendance below ${threshold}%.`,
        columns: ["Student", "Admission No", "Batch", "Rate (%)", "P / L / A"],
        rows: lowRows,
      };
    }

    case "count_active_students": {
      const { rows } = await query<{ cnt: string | number }>(
        `SELECT COUNT(DISTINCT e.student_id)::int AS cnt
         FROM public.enrollments e
         JOIN public.students s ON s.workspace_id = e.workspace_id AND s.id = e.student_id
         WHERE e.workspace_id = $1 AND e.status = 'active' AND s.active = true`,
        [workspaceId]
      );
      const count = Number(rows[0]?.cnt ?? 0);

      return {
        answer: `There are currently ${count} active enrolled student(s).`,
        columns: ["Metric", "Value"],
        rows: [{ Metric: "Active Enrolled Students", Value: count }],
      };
    }

    case "list_pending_enquiries": {
      const { rows } = await query<{
        full_name: string;
        contact: string;
        status: string;
        source: string;
        course_name: string | null;
      }>(
        `SELECT eq.full_name, eq.contact, eq.status, eq.source, c.name AS course_name
         FROM public.enquiries eq
         LEFT JOIN public.courses c
           ON c.workspace_id = eq.workspace_id AND c.id = eq.interested_course_id
         WHERE eq.workspace_id = $1 AND eq.status IN ('new', 'contacted', 'interested')
         ORDER BY eq.created_at DESC`,
        [workspaceId]
      );

      return {
        answer:
          rows.length === 0
            ? "There are no open enquiries."
            : `There are ${rows.length} open enquiry record(s) awaiting follow-up or conversion.`,
        columns: ["Name", "Contact", "Course", "Status", "Source"],
        rows: rows.map((eq) => ({
          Name: eq.full_name,
          Contact: eq.contact,
          Course: eq.course_name ?? "—",
          Status: eq.status,
          Source: eq.source,
        })),
      };
    }

    case "unsupported":
    default:
      return {
        answer:
          "I can only answer read-only questions about this institute's fees, collections, attendance, enrolled students, and open enquiries. I cannot modify data, run SQL, or access other workspaces.",
        columns: [],
        rows: [],
      };
  }
}
