"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, MessagesSquare } from "lucide-react";
import { Campus } from "@/components/ui/Campus";
import { MetricArt } from "@/components/ui/MetricArt";
import { Alert, Badge, Card, Skeleton } from "@/components/ui/primitives";
import { formatDateIN, formatINR } from "@/lib/utils";

interface DashboardMetrics {
  institute_date: string;
  timezone: string;
  active_students_count: number;
  outstanding_fees_paise: number;
  overdue_fees_paise: number;
  collections_this_month_paise: number;
  unresolved_enquiries_count: number;
  today_attendance: {
    eligible_total: number;
    present: number;
    absent: number;
    late: number;
    leave: number;
    marked_total: number;
    unmarked: number;
  };
}

interface OpenEnquiry {
  id: string;
  full_name: string;
  contact: string;
  status: string;
  created_at: string;
  courses: { name: string } | null;
}

interface DueItem {
  obligation_id: string;
  studentName: string;
  admissionNo: string;
  batchName: string;
  due_date: string;
  outstanding_paise: number;
  overdue: boolean;
}

export default function OverviewPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [openEnquiries, setOpenEnquiries] = useState<OpenEnquiry[]>([]);
  const [dueList, setDueList] = useState<DueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/dashboard");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load dashboard");
        setMetrics(data.metrics);
        setOpenEnquiries(data.openEnquiries ?? []);
        setDueList(data.dueList ?? []);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load dashboard"
        );
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Skeleton className="h-72 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !metrics) {
    return <Alert tone="error">{error || "Unable to load overview"}</Alert>;
  }

  const att = metrics.today_attendance;

  return (
    <div className="overview">
      <div className="welcome">
        <Campus />
        <div>
          <h1>Institute Overview</h1>
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <CalendarDays size={16} />
            {formatDateIN(metrics.institute_date)}
            <span aria-hidden="true">&middot;</span>
            {metrics.timezone}
          </p>
        </div>
        <Link href="/assistant" className="ask">
          <MessagesSquare size={18} /> Ask AI Assistant
        </Link>
      </div>

      <div className="metrics">
        <section className="students">
          <MetricArt name="students" />
          <h2>Active Students</h2>
          <strong>{metrics.active_students_count}</strong>
          <Link href="/students">View directory <ArrowUpRight size={15} /></Link>
        </section>
        <section className="collections">
          <MetricArt name="collections" />
          <h2>Collections <small>This month (IST)</small></h2>
          <strong>{formatINR(metrics.collections_this_month_paise)}</strong>
          <Link href="/reports">
            View reports <ArrowUpRight size={15} />
          </Link>
        </section>
        <section className="fees">
          <MetricArt name="fees" />
          <h2>Outstanding Fees</h2>
          <strong>{formatINR(metrics.outstanding_fees_paise)}</strong>
          <p>Overdue: {formatINR(metrics.overdue_fees_paise)}</p>
        </section>
        <section className="attendance">
          <MetricArt name="attendance" />
          <h2>Today&apos;s Attendance</h2>
          <strong>{att.marked_total} <span>/ {att.eligible_total}</span></strong>
          <p>{att.present} present &middot; {att.unmarked} unmarked</p>
        </section>
      </div>

      <div className="queues">
        <Card>
          <div className="queue-head">
            <h2>Enquiry follow-ups <span>{metrics.unresolved_enquiries_count}</span></h2>
            <Link href="/enquiries">Manage all <ArrowUpRight size={15}/></Link>
            <p>New, contacted, and interested enquiries</p>
          </div>
          {!openEnquiries.length && <p className="empty">No unresolved enquiries.</p>}
          {openEnquiries.map((eq, index) => (
            <div key={eq.id} className="entry">
              <span aria-hidden="true" className={`initials tint-${index % 4}`}>
                {eq.full_name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("")}
              </span>
              <div className="grow min-w-0">
                <h3>{eq.full_name}</h3>
                <p>{eq.contact} &middot; {eq.courses?.name ?? "General"}</p>
              </div>
              <Badge tone={eq.status === "interested" ? "success" : eq.status === "contacted" ? "warning" : "info"}>
                {eq.status}
              </Badge>
            </div>
          ))}
        </Card>
        <Card>
          <div className="queue-head">
            <h2>Fee dues</h2>
            <Link href="/fees">Collect fees <ArrowUpRight size={15}/></Link>
            <p>Upcoming and overdue payments by due date</p>
          </div>
          {!dueList.length && <p className="empty">All fee obligations are settled.</p>}
          {dueList.map(d => (
            <div key={d.obligation_id} className="entry">
              <div className="grow min-w-0">
                <h3>{d.studentName}</h3>
                <p>{d.batchName} &middot; Due {formatDateIN(d.due_date)}</p>
              </div>
              <div className="text-right">
                <h3>{formatINR(d.outstanding_paise)}</h3>
                {d.overdue && <span className="late">Overdue</span>}
              </div>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
