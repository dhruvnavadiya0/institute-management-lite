"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  MessageSquarePlus,
  BookOpen,
  Layers,
  Users,
  CalendarCheck,
  IndianRupee,
  BarChart3,
  MessagesSquare,
  Settings,
  Menu,
  X,
  School,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import type { WorkspaceRole } from "@/lib/auth/session";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/enquiries", label: "Enquiries", icon: MessageSquarePlus },
  { href: "/students", label: "Students", icon: Users },
  { href: "/courses", label: "Courses", icon: BookOpen },
  { href: "/batches", label: "Batches", icon: Layers },
  { href: "/attendance", label: "Attendance", icon: CalendarCheck },
  { href: "/fees", label: "Fees & Payments", icon: IndianRupee },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/assistant", label: "AI Assistant", icon: MessagesSquare },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  workspaceName,
  userEmail,
  role,
  children,
}: {
  workspaceName: string;
  userEmail: string;
  role: WorkspaceRole;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="brand">
          <svg width="34" height="33" viewBox="0 0 36 34" fill="currentColor" aria-hidden="true">
            <path d="M17 31C13 26 7 24 1 24V5c6 0 12 3 16 8z"/>
            <path fill="#19b69b" d="M19 31c4-5 10-7 16-7V5c-6 0-12 3-16 8z"/>
            <path fill="#ff754a" d="M18 10Q15 6 10 4V0q6 2 8 5 2-3 8-5v4q-5 2-8 6"/>
          </svg>
          ClassDesk
        </div>
        <div className="institute"><School size={18}/>{workspaceName}</div>
        <nav aria-label="Primary navigation">
          {NAV_ITEMS.map(({href, label, icon: Icon}, index) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            const section = index === 0 ? "Workspace" : index === 6 ? "Finance" : index === 8 ? "Tools" : null;
            return (
              <React.Fragment key={href}>
                {section && <div className="nav-label">{section}</div>}
                <Link href={href} onClick={() => setMobileOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn("nav-link", active && "active")}>
                  <Icon size={18} strokeWidth={2}/>{label}
                </Link>
              </React.Fragment>
            );
          })}
        </nav>
      </div>
      <div className="account">
        <span aria-hidden="true">{userEmail.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0">
          <p className="capitalize font-semibold">{role}</p>
          <p className="truncate text-xs text-slate-500" title={userEmail}>{userEmail}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="no-print rail hidden w-60 shrink-0 lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          {navContent}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="animate-modal-backdrop fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="animate-drawer-slide relative z-10 w-64 rail overflow-y-auto shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-100"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-slate-900">
            {workspaceName}
          </span>
          <Badge tone={role === "admin" ? "info" : "neutral"}>{role}</Badge>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-7 xl:p-10">
          <div key={pathname}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
