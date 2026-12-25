import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { getOptionalPageSession } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const result = await getOptionalPageSession();

  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      redirect("/login");
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md space-y-4 p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900">
                Workspace Session Unavailable
              </h1>
              <p className="mt-1 text-sm text-slate-600">{result.message}</p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
            >
              Go to Sign In
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <AppShell
      workspaceName={result.session.workspaceName}
      userEmail={result.session.email}
      role={result.session.role}
    >
      {children}
    </AppShell>
  );
}
