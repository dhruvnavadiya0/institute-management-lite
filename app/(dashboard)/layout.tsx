import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session } = await requirePageSession();

  return (
    <AppShell
      workspaceName={session.workspaceName}
      userEmail={session.email}
      role={session.role}
    >
      {children}
    </AppShell>
  );
}
