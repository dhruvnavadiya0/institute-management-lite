import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/database.types";
import type { AiIntentPayload } from "@/lib/ai/intent-schema";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { formatDateIN, formatINR, getMonthStartIST, getTodayIST } from "@/lib/utils";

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
    return { from, to: today, label: `last 7 days (${formatDateIN(from)} – ${formatDateIN(today)})` };
  }
  const monthStart = getMonthStartIST();
  return {
    from: monthStart,
    to: today,
    label: `this month (${formatDateIN(monthStart)} – ${formatDateIN(today)})`,
  };
}

export async function executeIntentQuery(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  payload: AiIntentPayload
): Promise<QueryResultPayload> {
  const { intent, filters } = payload;

  switch (intent) {
    case "list_overdue_fees":
    case "list_outstanding_fees": {
      const onlyOverdue = intent === "list_overdue_fees";
      const [balRes, stuRes, batRes] = await Promise.all([
        supabase
          .from("v_fee_balances")
          .select("*")
          .eq("workspace_id", workspaceId)
          .gt("outstanding_paise", 0)
          .order("due_date", { ascending: true }),
        supabase
          .from("students")
          .select("id, full_name, admission_no")
          .eq("workspace_id", workspaceId),
        supabase
          .from("batches")
          .select("id, name")
          .eq("workspace_id", workspaceId),
      ]);
      if (balRes.error) throw balRes.error;
      if (stuRes.error) throw stuRes.error;
      if (batRes.error) throw batRes.error;

      const sMap = new Map((stuRes.data ?? []).map((s) => [s.id, s]));
      const bMap = new Map((batRes.data ?? []).map((b) => [b.id, b]));

      let items = (balRes.data ?? []).filter((r) =>
        onlyOverdue ? Boolean(r.overdue) : true
      );

      if (filters.batchName) {
        const needle = filters.batchName.toLowerCase();
        items = items.filter((r) =>
          (r.batch_id ? bMap.get(r.batch_id)?.name ?? "" : "")
            .toLowerCase()
            .includes(needle)
        );
      }

      const totalPaise = items.reduce(
        (acc, r) => acc + (r.outstanding_paise ?? 0),
        0
      );

      const rows = items.slice(0, 25).map((r) => {
        const st = r.student_id ? sMap.get(r.student_id) : null;
        const bt = r.batch_id ? bMap.get(r.batch_id) : null;
        return {
          Student: st?.full_name ?? "Unknown",
          "Admission No": st?.admission_no ?? "—",
          Batch: bt?.name ?? "—",
          "Due Date": formatDateIN(r.due_date),
          Outstanding: formatINR(r.outstanding_paise),
          Status: r.overdue ? "Overdue" : (r.payment_status ?? "unpaid"),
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

      const { data: matches, error: sErr } = await supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("workspace_id", workspaceId)
        .ilike("full_name", `%${nameQuery}%`)
        .limit(10);

      if (sErr) throw sErr;
      if (!matches || matches.length === 0) {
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
      const { data: fees, error: fErr } = await supabase
        .from("v_fee_balances")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("student_id", student.id);

      if (fErr) throw fErr;

      const totalOutstanding = (fees ?? []).reduce(
        (acc, f) => acc + (f.outstanding_paise ?? 0),
        0
      );

      return {
        answer: `${student.full_name} (${student.admission_no}) has a total outstanding balance of ${formatINR(totalOutstanding)}.`,
        columns: ["Label", "Due Date", "Agreed", "Paid", "Outstanding", "Status"],
        rows: (fees ?? []).map((f) => ({
          Label: f.label ?? "Fee",
          "Due Date": formatDateIN(f.due_date),
          Agreed: formatINR(f.amount_paise),
          Paid: formatINR(f.posted_paid_paise),
          Outstanding: formatINR(f.outstanding_paise),
          Status: f.overdue ? "Overdue" : (f.payment_status ?? "unpaid"),
        })),
      };
    }

    case "get_collections": {
      const { from, to, label } = resolvePeriodDates(filters);
      const { data, error } = await supabase
        .from("payments")
        .select("amount_paise, method, paid_at, reference")
        .eq("workspace_id", workspaceId)
        .eq("status", "posted")
        .gte("paid_at", `${from}T00:00:00+05:30`)
        .lte("paid_at", `${to}T23:59:59+05:30`)
        .order("paid_at", { ascending: false });

      if (error) throw error;
      const totalPaise = (data ?? []).reduce(
        (acc, p) => acc + p.amount_paise,
        0
      );

      return {
        answer: `Posted collections for ${label} (Asia/Kolkata): ${formatINR(totalPaise)} across ${(data ?? []).length} payment(s). Voided payments are excluded.`,
        columns: ["Reference", "Date", "Method", "Amount"],
        rows: (data ?? []).slice(0, 20).map((p) => ({
          Reference: p.reference,
          Date: formatDateIN(p.paid_at),
          Method: p.method.toUpperCase(),
          Amount: formatINR(p.amount_paise),
        })),
      };
    }

    case "get_attendance_summary": {
      const { from, to, label } = resolvePeriodDates(filters);
      const { data, error } = await supabase
        .from("attendance")
        .select("status")
        .eq("workspace_id", workspaceId)
        .gte("attendance_date", from)
        .lte("attendance_date", to);

      if (error) throw error;
      const counts = { present: 0, absent: 0, late: 0, leave: 0 };
      for (const row of data ?? []) {
        counts[row.status]++;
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
          {
            Metric: "Attendance Rate",
            Count: rate === null ? "—" : `${rate}%`,
          },
        ],
      };
    }

    case "list_low_attendance": {
      const threshold = filters.thresholdPercent ?? 75;
      const [attRes, enrRes] = await Promise.all([
        supabase
          .from("attendance")
          .select("enrollment_id, status")
          .eq("workspace_id", workspaceId),
        supabase
          .from("enrollments")
          .select("id, students(full_name, admission_no), batches(name)")
          .eq("workspace_id", workspaceId)
          .eq("status", "active"),
      ]);
      if (attRes.error) throw attRes.error;
      if (enrRes.error) throw enrRes.error;

      const byEnr = new Map<
        string,
        { present: number; absent: number; late: number; leave: number }
      >();
      for (const a of attRes.data ?? []) {
        const b = byEnr.get(a.enrollment_id) ?? {
          present: 0,
          absent: 0,
          late: 0,
          leave: 0,
        };
        b[a.status]++;
        byEnr.set(a.enrollment_id, b);
      }

      const lowRows: Record<string, string | number>[] = [];
      for (const e of enrRes.data ?? []) {
        const c = byEnr.get(e.id);
        if (!c) continue;
        const rate = calculateAttendanceRate(c);
        if (rate !== null && rate < threshold) {
          const st = e.students as unknown as {
            full_name: string;
            admission_no: string;
          } | null;
          const bt = e.batches as unknown as { name: string } | null;
          lowRows.push({
            Student: st?.full_name ?? "Unknown",
            "Admission No": st?.admission_no ?? "—",
            Batch: bt?.name ?? "—",
            "Rate (%)": `${rate}%`,
            "P / L / A": `${c.present} / ${c.late} / ${c.absent}`,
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
      const { data, error } = await supabase
        .from("enrollments")
        .select("student_id, students!inner(active)")
        .eq("workspace_id", workspaceId)
        .eq("status", "active")
        .eq("students.active", true);

      if (error) throw error;
      const distinct = new Set((data ?? []).map((r) => r.student_id));
      return {
        answer: `There are currently ${distinct.size} active enrolled student(s).`,
        columns: ["Metric", "Value"],
        rows: [{ Metric: "Active Enrolled Students", Value: distinct.size }],
      };
    }

    case "list_pending_enquiries": {
      const { data, error } = await supabase
        .from("enquiries")
        .select("full_name, contact, status, source, courses(name)")
        .eq("workspace_id", workspaceId)
        .in("status", ["new", "contacted", "interested"])
        .order("created_at", { ascending: false });

      if (error) throw error;
      const rows = (data ?? []).map((eq) => ({
        Name: eq.full_name,
        Contact: eq.contact,
        Course: (eq.courses as unknown as { name: string } | null)?.name ?? "—",
        Status: eq.status,
        Source: eq.source,
      }));

      return {
        answer:
          rows.length === 0
            ? "There are no open enquiries."
            : `There are ${rows.length} open enquiry record(s) awaiting follow-up or conversion.`,
        columns: ["Name", "Contact", "Course", "Status", "Source"],
        rows,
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
