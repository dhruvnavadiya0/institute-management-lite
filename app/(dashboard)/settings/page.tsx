import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { Badge, Card } from "@/components/ui/primitives";

export default async function SettingsPage() {
  const { session } = await requirePageSession();
  const geminiModel = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">
          Workspace configuration, active role, and AI provider status.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Workspace & Account
          </h2>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Institute Name</dt>
              <dd className="font-medium text-slate-900">
                {session.workspaceName}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Timezone</dt>
              <dd className="font-medium text-slate-900">{session.timezone}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Signed-in User</dt>
              <dd className="font-medium text-slate-900">{session.email}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Workspace Role</dt>
              <dd>
                <Badge tone={session.role === "admin" ? "info" : "neutral"}>
                  {session.role}
                </Badge>
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Dataset</dt>
              <dd>
                <Badge tone="warning">Fictional Demonstration Data</Badge>
              </dd>
            </div>
          </dl>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            AI Assistant Provider
          </h2>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Active Provider</dt>
              <dd className="font-medium uppercase text-slate-900">Gemini</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Gemini Model</dt>
              <dd className="font-mono text-xs text-slate-900">
                {geminiModel}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Gemini API Key</dt>
              <dd>
                <Badge tone={geminiConfigured ? "success" : "neutral"}>
                  {geminiConfigured ? "configured" : "not configured"}
                </Badge>
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-slate-500">
            The AI assistant is strictly read-only and maps questions to
            allowlisted parameterized queries. Core institute operations work
            even when the AI provider is unavailable.
          </p>
        </Card>
      </div>
    </div>
  );
}
