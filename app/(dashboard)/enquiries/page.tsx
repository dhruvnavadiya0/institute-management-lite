"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, UserCheck } from "lucide-react";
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
import { formatDateIN, getTodayIST, rupeesToPaise } from "@/lib/utils";

interface Course {
  id: string;
  name: string;
  active: boolean;
}

interface Batch {
  id: string;
  name: string;
  course_id: string;
  fee_paise: number;
  active: boolean;
}

interface Enquiry {
  id: string;
  full_name: string;
  contact: string;
  interested_course_id: string | null;
  source: string;
  notes: string;
  status: "new" | "contacted" | "interested" | "converted" | "lost";
  converted_student_id: string | null;
  created_at: string;
  courses: { id: string; name: string } | null;
}

const STATUS_TONE: Record<
  Enquiry["status"],
  "info" | "warning" | "success" | "neutral" | "danger"
> = {
  new: "info",
  contacted: "warning",
  interested: "info",
  converted: "success",
  lost: "danger",
};

export default function EnquiriesPage() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Enquiry | null>(null);
  const [fullName, setFullName] = useState("");
  const [contact, setContact] = useState("");
  const [courseId, setCourseId] = useState("");
  const [source, setSource] = useState("walk_in");
  const [notes, setNotes] = useState("");
  const [editStatus, setEditStatus] = useState<
    "new" | "contacted" | "interested" | "lost"
  >("new");
  const [submitting, setSubmitting] = useState(false);

  // Convert modal
  const [convertTarget, setConvertTarget] = useState<Enquiry | null>(null);
  const [admissionNo, setAdmissionNo] = useState("");
  const [batchId, setBatchId] = useState("");
  const [feeRupees, setFeeRupees] = useState("15000");
  const [dueDate, setDueDate] = useState(getTodayIST());
  const [guardianName, setGuardianName] = useState("");
  const [guardianContact, setGuardianContact] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (search.trim()) params.set("q", search.trim());

      const [eqRes, cRes, bRes] = await Promise.all([
        fetch(`/api/enquiries?${params.toString()}`),
        fetch("/api/courses"),
        fetch("/api/batches"),
      ]);

      const eqJson = await eqRes.json();
      const cJson = await cRes.json();
      const bJson = await bRes.json();

      if (!eqRes.ok) throw new Error(eqJson.error || "Failed to load enquiries");
      setEnquiries(eqJson.enquiries ?? []);
      setCourses((cJson.courses ?? []).filter((c: Course) => c.active));
      setBatches((bJson.batches ?? []).filter((b: Batch) => b.active));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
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

  function openCreate() {
    setEditing(null);
    setFullName("");
    setContact("");
    setCourseId("");
    setSource("walk_in");
    setNotes("");
    setEditStatus("new");
    setFormOpen(true);
  }

  function openEdit(item: Enquiry) {
    setEditing(item);
    setFullName(item.full_name);
    setContact(item.contact);
    setCourseId(item.interested_course_id ?? "");
    setSource(item.source);
    setNotes(item.notes);
    setEditStatus(
      item.status === "converted" ? "interested" : item.status
    );
    setFormOpen(true);
  }

  function openConvert(item: Enquiry) {
    setConvertTarget(item);
    const suffix = Math.floor(100 + Math.random() * 900);
    setAdmissionNo(`SLC-2026-${suffix}`);
    const matchingBatch =
      batches.find((b) => b.course_id === item.interested_course_id) ??
      batches[0];
    setBatchId(matchingBatch?.id ?? "");
    setFeeRupees(
      matchingBatch ? String(Math.round(matchingBatch.fee_paise / 100)) : "0"
    );
    setDueDate(getTodayIST());
    setGuardianName("");
    setGuardianContact("");
  }

  async function handleSaveEnquiry(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const payload = {
        fullName,
        contact,
        interestedCourseId: courseId || null,
        source,
        notes,
        ...(editing ? { status: editStatus } : {}),
      };

      const res = await fetch(
        editing ? `/api/enquiries/${editing.id}` : "/api/enquiries",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save enquiry");

      setFormOpen(false);
      setSuccess(editing ? "Enquiry updated." : "Enquiry added.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save enquiry");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConvert(e: React.FormEvent) {
    e.preventDefault();
    if (!convertTarget) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    const feePaise = rupeesToPaise(feeRupees);
    if (feePaise === null) {
      setError("Enter a valid non-negative fee amount in rupees.");
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api/enquiries/${convertTarget.id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admissionNo,
          batchId,
          guardianName: guardianName || null,
          guardianContact: guardianContact || null,
          feePaise,
          dueDate,
          feeLabel: "Course Fee",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Conversion failed");

      setConvertTarget(null);
      setSuccess(
        `Converted ${convertTarget.full_name} to an admitted student.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Enquiries</h1>
          <p className="text-sm text-slate-500">
            Track prospective admissions and convert them into enrolled students.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Enquiry
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by name or contact..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="sm:w-48"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="new">New</option>
            <option value="contacted">Contacted</option>
            <option value="interested">Interested</option>
            <option value="converted">Converted</option>
            <option value="lost">Lost</option>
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
        ) : enquiries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No enquiries match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Prospective Student</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Interested Course</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {enquiries.map((eq) => (
                  <tr key={eq.id} className="hover:bg-slate-50/70">
                    <td data-label="Prospective Student" className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {eq.full_name}
                      </p>
                      {eq.notes && (
                        <p className="max-w-xs truncate text-xs text-slate-500">
                          {eq.notes}
                        </p>
                      )}
                    </td>
                    <td data-label="Contact" className="px-4 py-3 text-slate-700">{eq.contact}</td>
                    <td data-label="Interested Course" className="px-4 py-3 text-slate-700">
                      {eq.courses?.name ?? "—"}
                    </td>
                    <td data-label="Source" className="px-4 py-3 capitalize text-slate-600">
                      {eq.source.replace("_", " ")}
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <Badge tone={STATUS_TONE[eq.status]}>{eq.status}</Badge>
                    </td>
                    <td data-label="Created" className="px-4 py-3 text-slate-600">
                      {formatDateIN(eq.created_at)}
                    </td>
                    <td data-label="Actions" className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {eq.status === "converted" && eq.converted_student_id ? (
                          <Link
                            href={`/students/${eq.converted_student_id}`}
                            className="text-xs font-medium text-indigo-600 hover:underline"
                          >
                            View Student
                          </Link>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEdit(eq)}
                            >
                              Edit
                            </Button>
                            {eq.status !== "lost" && (
                              <Button
                                size="sm"
                                onClick={() => openConvert(eq)}
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Convert
                              </Button>
                            )}
                          </>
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

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Enquiry" : "New Enquiry"}
      >
        <form onSubmit={handleSaveEnquiry} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Full Name *
            </label>
            <Input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Aarav Demo"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Contact Number *
            </label>
            <Input
              type="tel"
              required
              pattern="[+\d\s\-()]{10,18}"
              title="Enter a valid 10 to 15 digit contact number"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="e.g. 9000000999"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Interested Course
              </label>
              <Select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
              >
                <option value="">Select course...</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Source
              </label>
              <Select
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="walk_in">Walk-in</option>
                <option value="phone">Phone</option>
                <option value="referral">Referral</option>
                <option value="website">Website</option>
              </Select>
            </div>
          </div>
          {editing && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status
              </label>
              <Select
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(
                    e.target.value as
                      | "new"
                      | "contacted"
                      | "interested"
                      | "lost"
                  )
                }
              >
                <option value="new">New</option>
                <option value="contacted">Contacted</option>
                <option value="interested">Interested</option>
                <option value="lost">Lost</option>
              </Select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Notes
            </label>
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Timing preferences, follow-up notes..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Enquiry"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Convert to Admission Modal */}
      <Modal
        open={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        title={`Convert Enquiry: ${convertTarget?.full_name ?? ""}`}
      >
        <form onSubmit={handleConvert} className="space-y-4">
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
                Assign Batch *
              </label>
              <Select
                required
                value={batchId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setBatchId(nextId);
                  const b = batches.find((x) => x.id === nextId);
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
                Fee Due Date *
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
                placeholder="Optional"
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
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConvertTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Converting..." : "Confirm Admission"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
