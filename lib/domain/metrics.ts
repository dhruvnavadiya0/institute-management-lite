/**
 * Deterministic domain calculations per INSTITUTE_MANAGEMENT_SPEC.md Section 7.
 */

export interface AttendanceCounts {
  present: number;
  absent: number;
  late: number;
  leave: number;
}

/**
 * Attendance rate = (present + late) / (present + absent + late) * 100.
 * Leave and unmarked are excluded. Returns null when denominator is 0 ("—").
 */
export function calculateAttendanceRate(counts: AttendanceCounts): number | null {
  const attended = counts.present + counts.late;
  const denominator = counts.present + counts.absent + counts.late;
  if (denominator === 0) return null;
  return Math.round((attended / denominator) * 1000) / 10;
}

export type DerivedFeeStatus = "unpaid" | "partial" | "paid";

export function deriveFeeStatus(
  amountPaise: number,
  postedPaidPaise: number
): {
  outstandingPaise: number;
  status: DerivedFeeStatus;
} {
  const outstandingPaise = Math.max(amountPaise - postedPaidPaise, 0);
  if (postedPaidPaise >= amountPaise) {
    return { outstandingPaise: 0, status: "paid" };
  }
  if (postedPaidPaise > 0) {
    return { outstandingPaise, status: "partial" };
  }
  return { outstandingPaise, status: "unpaid" };
}
