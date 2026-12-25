import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { getMonthStartIST, getTodayIST } from "@/lib/utils";
import { getDb } from "@/lib/db/sqlite";

export async function GET(request: NextRequest) {
  try {
    const { session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") || getMonthStartIST();
    const to = searchParams.get("to") || getTodayIST();
    const batchId = searchParams.get("batchId") || "all";

    const db = getDb();

    const payments = db
      .prepare(
        `SELECT p.id, p.amount_paise, p.paid_at, p.method, e.batch_id
         FROM payments p
         JOIN fee_obligations fo ON fo.workspace_id = p.workspace_id AND fo.id = p.obligation_id
         JOIN enrollments e ON e.workspace_id = fo.workspace_id AND e.id = fo.enrollment_id
         WHERE p.workspace_id = ? AND p.status = 'posted'
         ORDER BY p.paid_at ASC`
      )
      .all(session.workspaceId) as Array<{
      id: string;
      amount_paise: number;
      paid_at: string;
      method: string;
      batch_id: string;
    }>;

    const attendanceRows = db
      .prepare(
        `SELECT a.attendance_date, a.status, e.batch_id
         FROM attendance a
         JOIN enrollments e ON e.workspace_id = a.workspace_id AND e.id = a.enrollment_id
         WHERE a.workspace_id = ? AND a.attendance_date >= ? AND a.attendance_date <= ?
         ORDER BY a.attendance_date ASC`
      )
      .all(session.workspaceId, from, to) as Array<{
      attendance_date: string;
      status: "present" | "absent" | "late" | "leave";
      batch_id: string;
    }>;

    const batches = db
      .prepare("SELECT id, name FROM batches WHERE workspace_id = ? ORDER BY name ASC")
      .all(session.workspaceId) as Array<{ id: string; name: string }>;

    const collectionsByDate = new Map<string, number>();
    let totalCollectionsPaise = 0;
    let paymentCount = 0;

    for (const p of payments) {
      if (batchId !== "all" && p.batch_id !== batchId) continue;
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

    for (const a of attendanceRows) {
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

    const collectionsSeries = Array.from(collectionsByDate.entries()).map(
      ([date, amountPaise]) => ({
        date,
        amountPaise,
        amountRupees: Math.round(amountPaise / 100),
      })
    );

    const attendanceSeries = Array.from(attByDate.entries()).map(
      ([date, counts]) => ({
        date,
        ...counts,
        ratePercent: calculateAttendanceRate(counts),
      })
    );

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
      collectionsSeries,
      attendanceSeries,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
