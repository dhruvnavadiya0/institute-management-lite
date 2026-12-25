"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { formatDateIN, getTodayIST, rupeesToPaise } from "@/lib/utils";

interface Batch {
  id: string;
  name: string;
  fee_paise: number;
  active: boolean;
}

interface Student {
  id: string;
  admission_no: string;
  full_name: string;
  contact: string;
  guardian_name: string | null;
  admitted_on: string;
  active: boolean;
  enrollments: {
    id: string;
    batch_id: string;
    status: string;
    batches: { id: string; name: string } | null;
  }[];
}

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("true");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Direct admission modal
  const [admitOpen, setAdmitOpen] = useState(false);
  const [admissionNo, setAdmissionNo] = useState("");
  const [fullName, setFullName] = useState("");
  const [contact, setContact] = useState("");
  const [batchId, setBatchId] = useState("");
  const [feeRupees, setFeeRupees] = useState("15000");
  const [dueDate, setDueDate] = useState(getTodayIST());
  const [guardianName, setGuardianName] = useState("");
  const [guardianContact, setGuardianContact] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (batchFilter !== "all") params.set("batchId", batchFilter);
      if (statusFilter !== "all") params.set("active", statusFilter);

      const [sRes, bRes] = await Promise.all([
        fetch(`/api/students?${params.toString()}`),
        fetch("/api/batches"),
      ]);
      const sJson = await sRes.json();
      const bJson = await bRes.json();

      if (!sRes.ok) throw new Error(sJson.error || "Failed to load students");
      setStudents(sJson.students ?? []);
      setBatches((bJson.batches ?? []).filter((b: Batch) => b.active));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load students");
    } finally {
      setLoading(false);
    }
  }, [search, batchFilter, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  function openAdmit() {
    const suffix = Math.floor(100 + Math.random() * 900);
    setAdmissionNo(`SLC-2026-${suffix}`);
    setFullName("");
    setContact("");
    const defaultBatch = batches[0];
    setBatchId(defaultBatch?.id ?? "");
    setFeeRupees(
      defaultBatch ? String(Math.round(defaultBatch.fee_paise / 100)) : "0"
    );
    setDueDate(getTodayIST());
    setGuardianName("");
    setGuardianContact("");
    setAdmitOpen(true);
  }

  async function handleDirectAdmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    const feePaise = rupeesToPaise(feeRupees);
    if (feePaise === null) {
      setError("Enter a valid non-negative fee amount.");
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admissionNo,
          fullName,
          contact,
          batchId,
          guardianName: guardianName || null,
          guardianContact: guardianContact || null,
          feePaise,
          dueDate,
          feeLabel: "Course Fee",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to admit student");
      setAdmitOpen(false);
      setSuccess(`Admitted ${fullName} (${admissionNo}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to admit student");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Students</h1>
          <p className="text-sm text-slate-500">
            Student directory, batch assignments, and direct admissions.
          </p>
        </div>
        <Button onClick={openAdmit}>
          <Plus className="h-4 w-4" />
          Direct Admission
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by name, admission no, or contact..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="sm:w-52"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            aria-label="Filter by batch"
          >
            <option value="all">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Select
            className="sm:w-40"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by active status"
          >
            <option value="true">Active</option>
            <option value="false">Archived</option>
            <option value="all">All</option>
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
        ) : students.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No students found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Admission No</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Active Batches</th>
                  <th className="px-4 py-3">Admitted On</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td data-label="Admission No" className="px-4 py-3 font-mono text-xs text-slate-700">
                      {s.admission_no}
                    </td>
                    <td data-label="Student Name" className="px-4 py-3 font-medium text-slate-900">
                      {s.full_name}
                    </td>
                    <td data-label="Contact" className="px-4 py-3 text-slate-700">{s.contact}</td>
                    <td data-label="Active Batches" className="px-4 py-3 text-slate-700">
                      {(s.enrollments ?? [])
                        .filter((e) => e.status === "active")
                        .map((e) => e.batches?.name)
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </td>
                    <td data-label="Admitted On" className="px-4 py-3 text-slate-600">
                      {formatDateIN(s.admitted_on)}
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <Badge tone={s.active ? "success" : "neutral"}>
                        {s.active ? "active" : "archived"}
                      </Badge>
                    </td>
                    <td data-label="Profile" className="px-4 py-3 text-right">
                      <Link
                        href={`/students/${s.id}`}
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        Open Profile
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={admitOpen}
        onClose={() => setAdmitOpen(false)}
        title="Direct Student Admission"
      >
        <form onSubmit={handleDirectAdmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Admission No *
              </label>
              <Input
                required
                value={admissionNo}
                onChange={(e) => setAdmissionNo(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Student Name *
              </label>
              <Input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Contact *
              </label>
              <Input
                type="tel"
                required
                pattern="[+\d\s\-()]{10,18}"
                title="Enter a valid 10 to 15 digit contact number"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="9000000123"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Batch *
              </label>
              <Select
                required
                value={batchId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBatchId(id);
                  const b = batches.find((x) => x.id === id);
                  if (b) setFeeRupees(String(Math.round(b.fee_paise / 100)));
                }}
              >
                <option value="">Select batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Agreed Fee (INR) *
              </label>
              <Input
                type="number"
                min={0}
                step="0.01"
                required
                value={feeRupees}
                onChange={(e) => setFeeRupees(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Due Date *
              </label>
              <Input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Guardian Name
              </label>
              <Input
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Guardian Contact
              </label>
              <Input
                type="tel"
                pattern="[+\d\s\-()]{10,18}"
                title="Enter a valid 10 to 15 digit guardian contact number"
                value={guardianContact}
                onChange={(e) => setGuardianContact(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAdmitOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Admitting..." : "Admit Student"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
