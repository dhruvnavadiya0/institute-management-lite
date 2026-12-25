"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";
import { Alert, Card, Input, Select, Skeleton } from "@/components/ui/primitives";
import {
  formatDateIN,
  formatINR,
  getMonthStartIST,
  getTodayIST,
} from "@/lib/utils";

interface ReportResponse {
  from: string;
  to: string;
  batchId: string;
  batches: { id: string; name: string }[];
  summary: {
    totalCollectionsPaise: number;
    paymentCount: number;
    attendanceCounts: {
      present: number;
      absent: number;
      late: number;
      leave: number;
    };
    attendanceRatePercent: number | null;
  };
  collectionsSeries: {
    date: string;
    amountPaise: number;
    amountRupees: number;
  }[];
  attendanceSeries: {
    date: string;
    present: number;
    absent: number;
    late: number;
    leave: number;
    ratePercent: number | null;
  }[];
}

export default function ReportsPage() {
  const [from, setFrom] = useState(getMonthStartIST());
  const [to, setTo] = useState(getTodayIST());
  const [batchId, setBatchId] = useState("all");
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from, to, batchId });
      const res = await fetch(`/api/reports?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load reports");
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, [from, to, batchId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadReport();
    }, 0);
    return () => clearTimeout(t);
  }, [loadReport]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Reports</h1>
        <p className="text-sm text-slate-500">
          Actual posted collections and attendance trends (Asia/Kolkata) by date
          range and batch.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              From Date
            </label>
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              To Date
            </label>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Batch
            </label>
            <Select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
            >
              <option value="all">All batches</option>
              {(report?.batches ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        </div>
      ) : (
        report && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Card className="p-4">
                <p className="text-xs text-slate-500">
                  Posted Collections ({formatDateIN(report.from)} –{" "}
                  {formatDateIN(report.to)})
                </p>
                <p className="mt-1 text-2xl font-bold text-emerald-700">
                  {formatINR(report.summary.totalCollectionsPaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {report.summary.paymentCount} posted payments (voided excluded)
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-slate-500">
                  Attendance Rate (P+L) / (P+A+L)
                </p>
                <p className="mt-1 text-2xl font-bold text-indigo-700">
                  {report.summary.attendanceRatePercent === null
                    ? "—"
                    : `${report.summary.attendanceRatePercent}%`}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Leave ({report.summary.attendanceCounts.leave}) excluded from
                  denominator
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-slate-500">Attendance Breakdown</p>
                <p className="mt-1 text-sm font-medium text-slate-800">
                  Present: {report.summary.attendanceCounts.present} · Late:{" "}
                  {report.summary.attendanceCounts.late} · Absent:{" "}
                  {report.summary.attendanceCounts.absent}
                </p>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card className="p-5">
                <h2 className="mb-3 text-sm font-semibold text-slate-900">
                  Daily Collections (INR)
                </h2>
                {report.collectionsSeries.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No posted collections in this period.
                  </p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={report.collectionsSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e4e8f2" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar
                          dataKey="amountRupees"
                          name="Collected (INR)"
                          fill="#4864ec"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card className="p-5">
                <h2 className="mb-3 text-sm font-semibold text-slate-900">
                  Daily Attendance Rate (%)
                </h2>
                {report.attendanceSeries.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No attendance records in this period.
                  </p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={report.attendanceSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e4e8f2" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="ratePercent"
                          name="Rate (%)"
                          stroke="#00967c"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
          </>
        )
      )}
    </div>
  );
}
