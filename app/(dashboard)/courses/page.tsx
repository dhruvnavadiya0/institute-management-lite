"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { useWorkspaceRole } from "@/components/layout/AppShell";

interface Course {
  id: string;
  name: string;
  description: string;
  active: boolean;
  batches: { id: string; name: string; active: boolean }[];
}

export default function CoursesPage() {
  const role = useWorkspaceRole();
  const isAdmin = role === "admin";
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Course | null>(null);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/courses");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load courses");
      setCourses(data.courses ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load courses");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadCourses();
    }, 0);
    return () => clearTimeout(t);
  }, [loadCourses]);

  function openCreate() {
    setEditing(null);
    setName("");
    setDescription("");
    setModalOpen(true);
  }

  function openEdit(c: Course) {
    setEditing(c);
    setName(c.name);
    setDescription(c.description);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(
        editing ? `/api/courses/${editing.id}` : "/api/courses",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, description }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save course");
      setModalOpen(false);
      setSuccess(editing ? "Course updated." : "Course created.");
      await loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save course");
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
      const res = await fetch(`/api/courses/${archiveTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !archiveTarget.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      setSuccess(
        `Course "${archiveTarget.name}" marked ${!archiveTarget.active ? "active" : "archived"}.`
      );
      setArchiveTarget(null);
      await loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update course");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Courses</h1>
          <p className="text-sm text-slate-500">
            Configure academic courses offered by your institute (admin only for
            changes).
          </p>
        </div>
        {isAdmin && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Course
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <>
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </>
        ) : courses.length === 0 ? (
          <Card className="col-span-full p-8 text-center text-sm text-slate-500">
            No courses configured yet.
          </Card>
        ) : (
          courses.map((c) => (
            <Card key={c.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {c.name}
                  </h2>
                  <Badge tone={c.active ? "success" : "neutral"}>
                    {c.active ? "active" : "archived"}
                  </Badge>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {c.description || "No description provided."}
                </p>
                <p className="mt-3 text-xs text-slate-500">
                  {(c.batches ?? []).filter((b) => b.active).length} active
                  batches
                </p>
              </div>
              {isAdmin && (
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEdit(c)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setArchiveTarget(c)}
                  >
                    {c.active ? "Archive" : "Restore"}
                  </Button>
                </div>
              )}
            </Card>
          ))
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Course" : "Add Course"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Course Name *
            </label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mathematics Foundation"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Description
            </label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Course scope and target classes..."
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
              {submitting ? "Saving..." : "Save Course"}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={
          archiveTarget?.active ? "Confirm Archive Course" : "Confirm Restore Course"
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {archiveTarget?.active
              ? `Archive "${archiveTarget.name}"? Existing enrollments and history are preserved.`
              : `Restore "${archiveTarget?.name ?? ""}" to active courses?`}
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
                  ? "Archive Course"
                  : "Restore Course"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
