import { NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/api/responses";
import { calculateAttendanceRate } from "@/lib/domain/metrics";
import { getMonthStartIST, getTodayIST } from "@/lib/utils";

export async function GET(request: NextRequest) {
  try {
    const { supabase, session } = await requireApiSession();
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") || getMonthStartIST();
    const to = searchParams.get("to") || getTodayIST();
    const batchId = searchParams.get("batchId") || "all";

    const [paymentsRes, attendanceRes, batchesRes, enrollmentsRes] =
      await Promise.all([
        supabase
          .from("payments")
          .select("id, amount_paise, paid_at, method, obligation_id, fee_obligations(enrollment_id, enrollments(batch_id))")
          .eq("workspace_id", session.workspaceId)
          .eq("status", "posted")
          .gte("paid_at", `${from}T00:00:00+05:30`)
          .lte("paid_at", `${to}T23:59:59+05:30`)
          .order("paid_at", { ascending: true }),
        supabase
          .from("attendance")
          .select("attendance_date, status, enrollment_id, enrollments(batch_id)")
          .eq("workspace_id", session.workspaceId)
          .gte("attendance_date", from)
          .lte("attendance_date", to)
          .order("attendance_date", { ascending: true }),
        supabase
          .from("batches")
          .select("id, name")
          .eq("workspace_id", session.workspaceId)
          .order("name"),
        supabase
          .from("enrollments")
          .select("id, batch_id")
          .eq("workspace_id", session.workspaceId),
      ]);

    if (paymentsRes.error) throw paymentsRes.error;
    if (attendanceRes.error) throw attendanceRes.error;
    if (batchesRes.error) throw batchesRes.error;
    if (enrollmentsRes.error) throw enrollmentsRes.error;

    const filteredPayments = (paymentsRes.data ?? []).filter((p) => {
      if (batchId === "all") return true;
      const fo = p.fee_obligations as unknown as {
        enrollments?: { batch_id?: string };
      } | null;
      return fo?.enrollments?.batch_id === batchId;
    });

    const collectionsByDate = new Map<string, number>();
    let totalCollectionsPaise = 0;
    for (const p of filteredPayments) {
      const istDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(p.paid_at));
      collectionsByDate.set(
        istDate,
        (collectionsByDate.get(istDate) ?? 0) + p.amount_paise
      );
      totalCollectionsPaise += p.amount_paise;
    }

    const filteredAttendance = (attendanceRes.data ?? []).filter((a) => {
      if (batchId === "all") return true;
      const enr = a.enrollments as unknown as { batch_id?: string } | null;
      return enr?.batch_id === batchId;
    });

    const attByDate = new Map<
      string,
      { present: number; absent: number; late: number; leave: number }
    >();
    const totalCounts = { present: 0, absent: 0, late: 0, leave: 0 };

    for (const a of filteredAttendance) {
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
      batches: batchesRes.data ?? [],
      summary: {
        totalCollectionsPaise,
        paymentCount: filteredPayments.length,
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
