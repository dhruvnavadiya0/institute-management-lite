"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCheck, Save } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { formatDateIN, getTodayIST } from "@/lib/utils";

type AttendanceStatus = "present" | "absent" | "late" | "leave";

interface Batch {
  id: string;
  name: string;
  active: boolean;
}

interface RosterItem {
  enrollmentId: string;
  studentId: string;
  admissionNo: string;
  fullName: string;
  status: AttendanceStatus | null;
}

interface AttendanceSummary {
  present: number;
  absent: number;
  late: number;
  leave: number;
  unmarked: number;
  eligibleTotal: number;
  ratePercent: number | null;
}

interface HistoryRow {
  date: string;
  present: number;
  absent: number;
  late: number;
  leave: number;
  ratePercent: number | null;
}

const STATUS_OPTIONS: AttendanceStatus[] = [
  "present",
  "absent",
  "late",
  "leave",
];

export default function AttendancePage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [date, setDate] = useState(getTodayIST());
  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus | null>>(
    {}
  );
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    async function loadBatches() {
      try {
        const res = await fetch("/api/batches");
        const data = await res.json();
        const activeBatches = (data.batches ?? []).filter(
          (b: Batch) => b.active
        );
        setBatches(activeBatches);
        if (activeBatches.length > 0) {
          setBatchId(activeBatches[0].id);
        } else {
          setLoading(false);
        }
      } catch {
        setError("Failed to load batches");
        setLoading(false);
      }
    }
    loadBatches();
  }, []);

  const loadRoster = useCallback(async () => {
    if (!batchId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/attendance?batchId=${encodeURIComponent(batchId)}&date=${encodeURIComponent(date)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load attendance");
      setRoster(data.roster ?? []);
      setSummary(data.summary ?? null);
      setHistory(data.history ?? []);

      const initialMarks: Record<string, AttendanceStatus | null> = {};
      for (const item of data.roster ?? []) {
        initialMarks[item.enrollmentId] = item.status;
      }
      setMarks(initialMarks);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load attendance"
      );
    } finally {
      setLoading(false);
    }
  }, [batchId, date]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadRoster();
    }, 0);
    return () => clearTimeout(t);
  }, [loadRoster]);

  function markAllPresent() {
    const next: Record<string, AttendanceStatus | null> = {};
    for (const item of roster) {
      next[item.enrollmentId] = "present";
    }
    setMarks(next);
  }

  async function handleSave() {
    const records = Object.entries(marks)
      .filter(([, status]) => status !== null)
      .map(([enrollmentId, status]) => ({
        enrollmentId,
        status: status as AttendanceStatus,
      }));

    if (records.length === 0) {
      setError("Mark at least one student before saving.");
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId,
          attendanceDate: date,
          records,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save attendance");
      setSuccess(
        `Saved ${data.result?.saved_count ?? records.length} attendance marks for ${formatDateIN(date)}.`
      );
      await loadRoster();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save attendance"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Attendance</h1>
          <p className="text-sm text-slate-500">
            Mark daily batch attendance (Asia/Kolkata). Unmarked entries remain
            separate from Leave.
          </p>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Batch
            </label>
            <Select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:w-48">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Date (IST)
            </label>
            <Input
              type="date"
              max={getTodayIST()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={markAllPresent}
              disabled={roster.length === 0}
            >
              <CheckCheck className="h-4 w-4" />
              Mark All Present
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || roster.length === 0}
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Attendance"}
            </Button>
          </div>
        </div>
      </Card>

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <Card className="p-3">
            <p className="text-xs text-slate-500">Eligible</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">
              {summary.eligibleTotal}
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500">Present</p>
            <p className="mt-1 text-lg font-semibold text-emerald-700">
              {summary.present}
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500">Late</p>
            <p className="mt-1 text-lg font-semibold text-amber-700">
              {summary.late}
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500">Absent</p>
            <p className="mt-1 text-lg font-semibold text-rose-700">
              {summary.absent}
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500">Unmarked</p>
            <p className="mt-1 text-lg font-semibold text-slate-700">
              {summary.unmarked}
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slate-500">Rate (P+L)/(P+A+L)</p>
            <p className="mt-1 text-lg font-semibold text-indigo-700">
              {summary.ratePercent === null ? "—" : `${summary.ratePercent}%`}
            </p>
          </Card>
        </div>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : roster.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No eligible students enrolled in this batch on {formatDateIN(date)}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Admission No</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Mark Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {roster.map((item) => {
                  const current = marks[item.enrollmentId] ?? null;
                  return (
                    <tr key={item.enrollmentId} className="hover:bg-slate-50/70">
                      <td data-label="Admission No" className="px-4 py-3 font-mono text-xs text-slate-600">
                        {item.admissionNo}
                      </td>
                      <td data-label="Student Name" className="px-4 py-3 font-medium text-slate-900">
                        {item.fullName}
                      </td>
                      <td data-label="Mark Status" className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {STATUS_OPTIONS.map((opt) => {
                            const selected = current === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setMarks((prev) => ({
                                    ...prev,
                                    [item.enrollmentId]: opt,
                                  }))
                                }
                                className={`rounded-md border px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                                  selected
                                    ? opt === "present"
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : opt === "absent"
                                        ? "border-rose-600 bg-rose-600 text-white"
                                        : opt === "late"
                                          ? "border-amber-500 bg-amber-500 text-white"
                                          : "border-slate-700 bg-slate-700 text-white"
                                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                          {current === null && (
                            <Badge tone="neutral">unmarked</Badge>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {history.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Recent Batch Attendance History
          </h2>
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Present</th>
                  <th className="py-2 pr-4">Late</th>
                  <th className="py-2 pr-4">Absent</th>
                  <th className="py-2 pr-4">Leave</th>
                  <th className="py-2">Attendance Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.date}>
                    <td data-label="Date" className="py-2 pr-4 font-medium">
                      <button
                        type="button"
                        onClick={() => setDate(h.date)}
                        className="text-indigo-600 hover:underline"
                      >
                        {formatDateIN(h.date)}
                      </button>
                    </td>
                    <td data-label="Present" className="py-2 pr-4 text-emerald-700">{h.present}</td>
                    <td data-label="Late" className="py-2 pr-4 text-amber-700">{h.late}</td>
                    <td data-label="Absent" className="py-2 pr-4 text-rose-700">{h.absent}</td>
                    <td data-label="Leave" className="py-2 pr-4 text-slate-600">{h.leave}</td>
                    <td data-label="Attendance Rate" className="py-2 font-medium">
                      {h.ratePercent === null ? "—" : `${h.ratePercent}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
