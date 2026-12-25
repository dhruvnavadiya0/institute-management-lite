"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Printer, Search, IndianRupee, Ban } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { useWorkspaceRole } from "@/components/layout/AppShell";
import { formatDateIN, formatINR, rupeesToPaise } from "@/lib/utils";

interface FeeRow {
  obligation_id: string;
  studentName: string;
  admissionNo: string;
  batchName: string;
  label: string;
  due_date: string;
  amount_paise: number;
  posted_paid_paise: number;
  outstanding_paise: number;
  payment_status: "paid" | "partial" | "unpaid";
  overdue: boolean;
}

interface PaymentRow {
  id: string;
  obligation_id: string;
  amount_paise: number;
  paid_at: string;
  method: string;
  reference: string;
  status: "posted" | "voided";
  void_reason: string | null;
  studentName: string;
  admissionNo: string;
  batchName: string;
}

export default function FeesPage() {
  const role = useWorkspaceRole();
  const isAdmin = role === "admin";
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Payment modal
  const [payTarget, setPayTarget] = useState<FeeRow | null>(null);
  const [payRupees, setPayRupees] = useState("");
  const [method, setMethod] = useState("upi");
  const [reference, setReference] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Receipt modal
  const [receipt, setReceipt] = useState<PaymentRow | null>(null);

  // Void modal
  const [voidTarget, setVoidTarget] = useState<PaymentRow | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (search.trim()) params.set("q", search.trim());

      const res = await fetch(`/api/fees?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load fees");
      setFees(data.fees ?? []);
      setPayments(data.payments ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fees");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  function openPayModal(fee: FeeRow) {
    setPayTarget(fee);
    setPayRupees(String(fee.outstanding_paise / 100));
    setMethod("upi");
    const key = crypto.randomUUID();
    setReference(`SLC-${key.slice(0, 6).toUpperCase()}`);
    setIdempotencyKey(key);
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget || submitting) return;

    const amountPaise = rupeesToPaise(payRupees);
    if (amountPaise === null || amountPaise <= 0) {
      setError("Enter a valid positive amount.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          obligationId: payTarget.obligation_id,
          amountPaise,
          method,
          reference,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Payment failed");

      setPayTarget(null);
      setSuccess(
        `Recorded ${formatINR(amountPaise)} (Ref: ${data.payment?.reference ?? reference}). Remaining due: ${formatINR(data.payment?.outstanding_paise ?? 0)}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVoidPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget || submitting) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/payments/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to void payment");

      setVoidTarget(null);
      setVoidReason("");
      setSuccess(`Voided payment ${voidTarget.reference}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to void payment");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Fees & Payments
        </h1>
        <p className="text-sm text-slate-500">
          Track student fee obligations, record manual payments, print
          receipts, and audit voids.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search student, admission no, or batch..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="sm:w-48"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter fee status"
          >
            <option value="all">All obligations</option>
            <option value="overdue">Overdue</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : fees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No fee obligations match the filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Agreed Fee</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Outstanding</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fees.map((f) => (
                  <tr key={f.obligation_id} className="hover:bg-slate-50/70">
                    <td data-label="Student" className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {f.studentName}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {f.admissionNo}
                      </p>
                    </td>
                    <td data-label="Batch" className="px-4 py-3 text-slate-700">{f.batchName}</td>
                    <td data-label="Due Date" className="px-4 py-3 text-slate-600">
                      {formatDateIN(f.due_date)}
                    </td>
                    <td data-label="Agreed Fee" className="px-4 py-3">{formatINR(f.amount_paise)}</td>
                    <td data-label="Paid" className="px-4 py-3 text-emerald-700">
                      {formatINR(f.posted_paid_paise)}
                    </td>
                    <td data-label="Outstanding" className="px-4 py-3 font-semibold text-slate-900">
                      {formatINR(f.outstanding_paise)}
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <Badge
                        tone={
                          f.overdue
                            ? "danger"
                            : f.payment_status === "paid"
                              ? "success"
                              : "warning"
                        }
                      >
                        {f.overdue ? "overdue" : f.payment_status}
                      </Badge>
                    </td>
                    <td data-label="Action" className="px-4 py-3 text-right">
                      {f.outstanding_paise > 0 ? (
                        <Button size="sm" onClick={() => openPayModal(f)}>
                          <IndianRupee className="h-3.5 w-3.5" />
                          Record Payment
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Payment History */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Payment Records
          </h2>
        </div>
        {payments.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No payments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Paid At</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Reference" className="px-4 py-3 font-mono text-xs text-slate-700">
                      {p.reference}
                    </td>
                    <td data-label="Student" className="px-4 py-3 text-slate-900">
                      {p.studentName || "—"}
                    </td>
                    <td data-label="Amount" className="px-4 py-3 font-medium">
                      {formatINR(p.amount_paise)}
                    </td>
                    <td data-label="Method" className="px-4 py-3 uppercase text-xs text-slate-600">
                      {p.method.replace("_", " ")}
                    </td>
                    <td data-label="Paid At" className="px-4 py-3 text-slate-600">
                      {formatDateIN(p.paid_at)}
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <Badge
                        tone={p.status === "posted" ? "success" : "danger"}
                      >
                        {p.status}
                      </Badge>
                    </td>
                    <td data-label="Actions" className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReceipt(p)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Receipt
                        </Button>
                        {isAdmin && p.status === "posted" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setVoidTarget(p);
                              setVoidReason("");
                            }}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Void
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Record Payment — ${payTarget?.studentName ?? ""}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            Remaining balance:{" "}
            <span className="font-semibold text-slate-900">
              {formatINR(payTarget?.outstanding_paise ?? 0)}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Amount (INR) *
              </label>
              <Input
                type="number"
                min="1"
                step="0.01"
                required
                value={payRupees}
                onChange={(e) => setPayRupees(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Payment Method *
              </label>
              <Select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Receipt / Transaction Reference *
            </label>
            <Input
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPayTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Recording..." : "Confirm Payment"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Printable Receipt Modal */}
      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="Payment Receipt"
      >
        {receipt && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 p-4 text-sm">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    Summit Learning Centre
                  </p>
                  <p className="text-xs text-slate-500">Fee Payment Receipt</p>
                </div>
                <Badge tone={receipt.status === "posted" ? "success" : "danger"}>
                  {receipt.status}
                </Badge>
              </div>
              <dl className="mt-3 space-y-2">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Reference</dt>
                  <dd className="font-mono font-medium">{receipt.reference}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Student</dt>
                  <dd className="font-medium">
                    {receipt.studentName} ({receipt.admissionNo})
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Batch</dt>
                  <dd>{receipt.batchName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Date</dt>
                  <dd>{formatDateIN(receipt.paid_at)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Method</dt>
                  <dd className="uppercase">{receipt.method.replace("_", " ")}</dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
                  <dt>Amount Paid</dt>
                  <dd>{formatINR(receipt.amount_paise)}</dd>
                </div>
              </dl>
            </div>
            <div className="no-print flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReceipt(null)}>
                Close
              </Button>
              <Button onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print Receipt
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Void Modal */}
      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Payment (${voidTarget?.reference ?? ""})`}
      >
        <form onSubmit={handleVoidPayment} className="space-y-4">
          <Alert tone="info">
            Voiding a payment is an audited admin-only action and immediately
            updates outstanding fee balances.
          </Alert>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Reason for Voiding *
            </label>
            <Textarea
              required
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Duplicate entry or bounced cheque"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVoidTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={submitting}>
              {submitting ? "Voiding..." : "Confirm Void"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
