"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Skeleton,
} from "@/components/ui/primitives";
import { useWorkspaceRole } from "@/components/layout/AppShell";
import { formatDateIN, formatINR } from "@/lib/utils";

interface StudentDetail {
  id: string;
  admission_no: string;
  full_name: string;
  contact: string;
  guardian_name: string | null;
  guardian_contact: string | null;
  admitted_on: string;
  active: boolean;
  enrollments: {
    id: string;
    joined_on: string;
    status: string;
    batches: {
      id: string;
      name: string;
      schedule_text: string;
      courses: { name: string } | null;
    } | null;
  }[];
}

interface FeeRow {
  obligation_id: string;
  label: string;
  due_date: string;
  amount_paise: number;
  posted_paid_paise: number;
  outstanding_paise: number;
  payment_status: "paid" | "partial" | "unpaid";
  overdue: boolean;
}

interface AttendanceRow {
  id: string;
  attendance_date: string;
  status: "present" | "absent" | "late" | "leave";
}

export default function StudentProfilePage() {
  const role = useWorkspaceRole();
  const isAdmin = role === "admin";
  const params = useParams<{ id: string }>();
  const studentId = params.id;

  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [tab, setTab] = useState<"fees" | "attendance">("fees");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [contact, setContact] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianContact, setGuardianContact] = useState("");
  const [saving, setSaving] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/students/${studentId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load profile");
      setStudent(data.student);
      setFees(data.fees ?? []);
      setAttendance(data.attendance ?? []);
      setFullName(data.student.full_name);
      setContact(data.student.contact);
      setGuardianName(data.student.guardian_name ?? "");
      setGuardianContact(data.student.guardian_contact ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load profile");
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadProfile();
    }, 0);
    return () => clearTimeout(t);
  }, [loadProfile]);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          contact,
          guardianName: guardianName || null,
          guardianContact: guardianContact || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setSuccess("Student profile updated.");
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive() {
    if (!student) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !student.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setArchiveConfirmOpen(false);
      setSuccess(student.active ? "Student archived." : "Student restored.");
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (!student) {
    return <Alert tone="error">{error || "Student not found"}</Alert>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/students"
            className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Students
          </Link>
          <span className="text-slate-300">/</span>
          <h1 className="text-xl font-semibold text-slate-900">
            {student.full_name}
          </h1>
          <Badge tone={student.active ? "success" : "neutral"}>
            {student.active ? "active" : "archived"}
          </Badge>
        </div>
        {isAdmin && (
          <Button
            variant="outline"
            onClick={() => setArchiveConfirmOpen(true)}
          >
            {student.active ? "Archive Student" : "Restore Student"}
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-1">
          <h2 className="text-sm font-semibold text-slate-900">
            Student Details ({student.admission_no})
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Admitted on {formatDateIN(student.admitted_on)}
          </p>
          <form onSubmit={handleUpdate} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Full Name
              </label>
              <Input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Contact
              </label>
              <Input
                type="tel"
                required
                pattern="[+\d\s\-()]{10,18}"
                title="Enter a valid 10 to 15 digit contact number"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
            </div>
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
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </form>

          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Enrollments
            </h3>
            <ul className="mt-2 space-y-2 text-sm">
              {student.enrollments.map((e) => (
                <li
                  key={e.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                >
                  <p className="font-medium text-slate-900">
                    {e.batches?.name ?? "Batch"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {e.batches?.courses?.name} · Joined {formatDateIN(e.joined_on)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-200 pb-3">
            <Button
              size="sm"
              variant={tab === "fees" ? "primary" : "ghost"}
              onClick={() => setTab("fees")}
            >
              Fees ({fees.length})
            </Button>
            <Button
              size="sm"
              variant={tab === "attendance" ? "primary" : "ghost"}
              onClick={() => setTab("attendance")}
            >
              Recent Attendance ({attendance.length})
            </Button>
          </div>

          {tab === "fees" ? (
            fees.length === 0 ? (
              <p className="text-sm text-slate-500">No fee obligations.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="records w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2 pr-3">Label</th>
                      <th className="py-2 pr-3">Due Date</th>
                      <th className="py-2 pr-3">Agreed</th>
                      <th className="py-2 pr-3">Paid</th>
                      <th className="py-2 pr-3">Outstanding</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fees.map((f) => (
                      <tr key={f.obligation_id}>
                        <td data-label="Label" className="py-2.5 pr-3 font-medium">{f.label}</td>
                        <td data-label="Due Date" className="py-2.5 pr-3">
                          {formatDateIN(f.due_date)}
                        </td>
                        <td data-label="Agreed" className="py-2.5 pr-3">
                          {formatINR(f.amount_paise)}
                        </td>
                        <td data-label="Paid" className="py-2.5 pr-3">
                          {formatINR(f.posted_paid_paise)}
                        </td>
                        <td data-label="Outstanding" className="py-2.5 pr-3 font-medium">
                          {formatINR(f.outstanding_paise)}
                        </td>
                        <td data-label="Status" className="py-2.5">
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
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-4">
                  <Link
                    href="/fees"
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Record payment in Fees & Payments →
                  </Link>
                </div>
              </div>
            )
          ) : attendance.length === 0 ? (
            <p className="text-sm text-slate-500">No attendance marks yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendance.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3">
                        {formatDateIN(a.attendance_date)}
                      </td>
                      <td className="py-2">
                        <Badge
                          tone={
                            a.status === "present"
                              ? "success"
                              : a.status === "late"
                                ? "warning"
                                : a.status === "absent"
                                  ? "danger"
                                  : "neutral"
                          }
                        >
                          {a.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      <Modal
        open={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        title={
          student.active ? "Confirm Archive Student" : "Confirm Restore Student"
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {student.active
              ? `Archive ${student.full_name} (${student.admission_no})? Financial history and attendance records are preserved.`
              : `Restore ${student.full_name} (${student.admission_no}) to active students?`}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setArchiveConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={student.active ? "danger" : "primary"}
              disabled={saving}
              onClick={handleToggleArchive}
            >
              {saving
                ? "Updating..."
                : student.active
                  ? "Archive Student"
                  : "Restore Student"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
