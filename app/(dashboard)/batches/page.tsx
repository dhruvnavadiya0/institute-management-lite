"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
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
import { useWorkspaceRole } from "@/components/layout/AppShell";
import { formatINR, rupeesToPaise } from "@/lib/utils";

interface Course {
  id: string;
  name: string;
  active: boolean;
}

interface Batch {
  id: string;
  course_id: string;
  name: string;
  schedule_text: string;
  fee_paise: number;
  active: boolean;
  courses: { id: string; name: string } | null;
  enrollments: { id: string; status: string }[];
}

export default function BatchesPage() {
  const role = useWorkspaceRole();
  const isAdmin = role === "admin";
  const [batches, setBatches] = useState<Batch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Batch | null>(null);
  const [courseId, setCourseId] = useState("");
  const [name, setName] = useState("");
  const [scheduleText, setScheduleText] = useState("");
  const [feeRupees, setFeeRupees] = useState("15000");
  const [submitting, setSubmitting] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Batch | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bRes, cRes] = await Promise.all([
        fetch("/api/batches"),
        fetch("/api/courses"),
      ]);
      const bJson = await bRes.json();
      const cJson = await cRes.json();
      if (!bRes.ok) throw new Error(bJson.error || "Failed to load batches");
      setBatches(bJson.batches ?? []);
      setCourses((cJson.courses ?? []).filter((c: Course) => c.active));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load batches");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setCourseId(courses[0]?.id ?? "");
    setName("");
    setScheduleText("");
    setFeeRupees("15000");
    setModalOpen(true);
  }

  function openEdit(b: Batch) {
    setEditing(b);
    setCourseId(b.course_id);
    setName(b.name);
    setScheduleText(b.schedule_text);
    setFeeRupees(String(Math.round(b.fee_paise / 100)));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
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
      const res = await fetch(
        editing ? `/api/batches/${editing.id}` : "/api/batches",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            editing
              ? { name, scheduleText, feePaise }
              : { courseId, name, scheduleText, feePaise }
          ),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save batch");
      setModalOpen(false);
      setSuccess(editing ? "Batch updated." : "Batch created.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save batch");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmToggleActive() {
    if (!archiveTarget) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/batches/${archiveTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !archiveTarget.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update batch");
      setSuccess(
        `Batch "${archiveTarget.name}" ${!archiveTarget.active ? "activated" : "archived"}.`
      );
      setArchiveTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update batch");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Batches</h1>
          <p className="text-sm text-slate-500">
            Manage class schedules, default fee templates, and active batch
            rosters.
          </p>
        </div>
        {isAdmin && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Batch
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : batches.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No batches configured yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="records w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Course</th>
                  <th className="px-4 py-3">Schedule</th>
                  <th className="px-4 py-3">Fee Template</th>
                  <th className="px-4 py-3">Active Students</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {batches.map((b) => {
                  const activeCount = (b.enrollments ?? []).filter(
                    (e) => e.status === "active"
                  ).length;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td data-label="Batch" className="px-4 py-3 font-medium text-slate-900">
                        {b.name}
                      </td>
                      <td data-label="Course" className="px-4 py-3 text-slate-700">
                        {b.courses?.name ?? "—"}
                      </td>
                      <td data-label="Schedule" className="px-4 py-3 text-slate-600">
                        {b.schedule_text || "—"}
                      </td>
                      <td data-label="Fee Template" className="px-4 py-3 font-medium text-slate-900">
                        {formatINR(b.fee_paise)}
                      </td>
                      <td data-label="Active Students" className="px-4 py-3">
                        <Link
                          href={`/students?batchId=${b.id}`}
                          className="text-indigo-600 hover:underline"
                        >
                          {activeCount} students
                        </Link>
                      </td>
                      <td data-label="Status" className="px-4 py-3">
                        <Badge tone={b.active ? "success" : "neutral"}>
                          {b.active ? "active" : "archived"}
                        </Badge>
                      </td>
                      {isAdmin && (
                        <td data-label="Actions" className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEdit(b)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setArchiveTarget(b)}
                            >
                              {b.active ? "Archive" : "Restore"}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Batch" : "Add Batch"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editing && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Course *
              </label>
              <Select
                required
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
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Batch Name *
            </label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mathematics Batch C"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Schedule
            </label>
            <Input
              value={scheduleText}
              onChange={(e) => setScheduleText(e.target.value)}
              placeholder="e.g. Mon / Wed / Fri · 4:00 PM – 5:30 PM"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Default Fee (INR) *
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
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save Batch"}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={
          archiveTarget?.active ? "Confirm Archive Batch" : "Confirm Restore Batch"
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {archiveTarget?.active
              ? `Archive "${archiveTarget.name}"? New admissions to this batch will be disabled while existing records remain intact.`
              : `Restore "${archiveTarget?.name ?? ""}" to active batches?`}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setArchiveTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={archiveTarget?.active ? "danger" : "primary"}
              disabled={submitting}
              onClick={confirmToggleActive}
            >
              {submitting
                ? "Updating..."
                : archiveTarget?.active
                  ? "Archive Batch"
                  : "Restore Batch"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
