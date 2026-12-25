import type { AiIntentPayload } from "@/lib/ai/intent-schema";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { formatDateIN, formatINR, getMonthStartIST, getTodayIST } from "@/lib/utils";
import { getStore } from "@/lib/db/store";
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

export function executeIntentQuery(
  workspaceId: string,
  payload: AiIntentPayload
): QueryResultPayload {
  const { intent, filters } = payload;
  const db = getStore();

  switch (intent) {
    case "list_overdue_fees":
    case "list_outstanding_fees": {
      const onlyOverdue = intent === "list_overdue_fees";
      const balances = listFeeBalances(workspaceId, { onlyOutstanding: true });
      const sMap = new Map(
        db.students
          .filter((s) => s.workspace_id === workspaceId)
          .map((s) => [s.id, s])
      );
      const bMap = new Map(
        db.batches
          .filter((b) => b.workspace_id === workspaceId)
          .map((b) => [b.id, b])
      );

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
      const nameQuery = filters.studentName?.trim().toLowerCase();
      if (!nameQuery) {
        return {
          answer: "Please specify which student's fee balance you want to check.",
          columns: [],
          rows: [],
        };
      }

      const matches = db.students
        .filter(
          (s) =>
            s.workspace_id === workspaceId &&
            s.full_name.toLowerCase().includes(nameQuery)
        )
        .slice(0, 10);

      if (matches.length === 0) {
        return {
          answer: `No student matching "${filters.studentName}" was found in this workspace.`,
          columns: [],
          rows: [],
        };
      }

      if (matches.length > 1) {
        return {
          answer: `Multiple students matched "${filters.studentName}". Please specify one:`,
          columns: ["Student", "Admission No"],
          rows: matches.map((m) => ({
            Student: m.full_name,
            "Admission No": m.admission_no,
          })),
        };
      }

      const student = matches[0];
      const fees = listFeeBalances(workspaceId, { studentId: student.id });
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
      const filtered = db.payments
        .filter((p) => {
          if (p.workspace_id !== workspaceId || p.status !== "posted") {
            return false;
          }
          const istDate = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(p.paid_at));
          return istDate >= from && istDate <= to;
        })
        .sort((a, b) => b.paid_at.localeCompare(a.paid_at));

      const totalPaise = filtered.reduce((acc, p) => acc + p.amount_paise, 0);

      return {
        answer: `Posted collections for ${label} (Asia/Kolkata): ${formatINR(totalPaise)} across ${filtered.length} payment(s). Voided payments are excluded.`,
        columns: ["Reference", "Date", "Method", "Amount"],
        rows: filtered.slice(0, 20).map((p) => ({
          Reference: p.reference,
          Date: formatDateIN(p.paid_at),
          Method: p.method.toUpperCase(),
          Amount: formatINR(p.amount_paise),
        })),
      };
    }

    case "get_attendance_summary": {
      const { from, to, label } = resolvePeriodDates(filters);
      const counts = { present: 0, absent: 0, late: 0, leave: 0 };
      for (const row of db.attendance) {
        if (
          row.workspace_id === workspaceId &&
          row.attendance_date >= from &&
          row.attendance_date <= to
        ) {
          counts[row.status]++;
        }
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
      const sMap = new Map(
        db.students
          .filter((s) => s.workspace_id === workspaceId)
          .map((s) => [s.id, s])
      );
      const bMap = new Map(
        db.batches
          .filter((b) => b.workspace_id === workspaceId)
          .map((b) => [b.id, b])
      );

      const byEnr = new Map<
        string,
        { present: number; absent: number; late: number; leave: number }
      >();
      for (const a of db.attendance) {
        if (a.workspace_id !== workspaceId) continue;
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
      for (const e of db.enrollments) {
        if (e.workspace_id !== workspaceId || e.status !== "active") continue;
        const c = byEnr.get(e.id);
        if (!c) continue;
        const rate = calculateAttendanceRate(c);
        if (rate !== null && rate < threshold) {
          lowRows.push({
            Student: sMap.get(e.student_id)?.full_name ?? "Unknown",
            "Admission No": sMap.get(e.student_id)?.admission_no ?? "—",
            Batch: bMap.get(e.batch_id)?.name ?? "—",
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
      const activeStudentIds = new Set(
        db.students
          .filter((s) => s.workspace_id === workspaceId && s.active)
          .map((s) => s.id)
      );
      const enrolled = new Set(
        db.enrollments
          .filter(
            (e) =>
              e.workspace_id === workspaceId &&
              e.status === "active" &&
              activeStudentIds.has(e.student_id)
          )
          .map((e) => e.student_id)
      );

      return {
        answer: `There are currently ${enrolled.size} active enrolled student(s).`,
        columns: ["Metric", "Value"],
        rows: [{ Metric: "Active Enrolled Students", Value: enrolled.size }],
      };
    }

    case "list_pending_enquiries": {
      const cMap = new Map(
        db.courses
          .filter((c) => c.workspace_id === workspaceId)
          .map((c) => [c.id, c])
      );
      const rows = db.enquiries
        .filter(
          (eq) =>
            eq.workspace_id === workspaceId &&
            (eq.status === "new" ||
              eq.status === "contacted" ||
              eq.status === "interested")
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((eq) => ({
          Name: eq.full_name,
          Contact: eq.contact,
          Course: eq.interested_course_id
            ? cMap.get(eq.interested_course_id)?.name ?? "—"
            : "—",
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
