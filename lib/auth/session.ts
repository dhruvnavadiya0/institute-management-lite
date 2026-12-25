import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/db/database.types";

export type WorkspaceRole = Database["public"]["Enums"]["workspace_role"];

export interface WorkspaceSession {
  userId: string;
  email: string;
  workspaceId: string;
  workspaceName: string;
  timezone: string;
  role: WorkspaceRole;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403
  ) {
    super(message);
  }
}

/**
 * Resolve authenticated user and their workspace membership from Supabase session.
 * When login UI is deferred, falls back to local DEMO_AUTO_SIGNIN_* credentials.
 */
export async function requireApiSession(
  allowedRoles?: WorkspaceRole[]
): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  session: WorkspaceSession;
}> {
  const supabase = await createClient();
  let {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (
    (userError || !user) &&
    process.env.DEMO_AUTO_SIGNIN_EMAIL &&
    process.env.DEMO_AUTO_SIGNIN_PASSWORD
  ) {
    const signInRes = await supabase.auth.signInWithPassword({
      email: process.env.DEMO_AUTO_SIGNIN_EMAIL,
      password: process.env.DEMO_AUTO_SIGNIN_PASSWORD,
    });
    user = signInRes.data.user;
    userError = signInRes.error;
  }

  if (userError || !user) {
    throw new AuthError("Authentication required", 401);
  }

  const { data: membership, error: memberError } = await supabase
    .from("workspace_members")
    .select("workspace_id, role, workspaces(name, timezone)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (memberError || !membership) {
    throw new AuthError("No workspace membership found for this account", 403);
  }

  const ws = membership.workspaces as unknown as {
    name: string;
    timezone: string;
  } | null;

  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    throw new AuthError(
      `Insufficient permissions: requires ${allowedRoles.join(" or ")}`,
      403
    );
  }

  return {
    supabase,
    session: {
      userId: user.id,
      email: user.email ?? "",
      workspaceId: membership.workspace_id,
      workspaceName: ws?.name ?? "Institute Workspace",
      timezone: ws?.timezone ?? "Asia/Kolkata",
      role: membership.role,
    },
  };
}

/**
 * Server Component helper: resolves workspace session.
 */
export async function requirePageSession(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  session: WorkspaceSession;
}> {
  return requireApiSession();
}
