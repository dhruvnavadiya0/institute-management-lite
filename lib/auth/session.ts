import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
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
    public readonly status: 401 | 403 | 503
  ) {
    super(message);
  }
}

export type PageSessionResult =
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      session: WorkspaceSession;
    }
  | {
      ok: false;
      reason: "missing_env" | "unauthenticated" | "no_workspace" | "error";
      message: string;
    };

/**
 * Resolve authenticated user and their workspace membership without throwing.
 * Safe for Server Components (prevents unhandled SSR exceptions).
 */
export async function getOptionalPageSession(): Promise<PageSessionResult> {
  if (!getSupabasePublicEnv()) {
    return {
      ok: false,
      reason: "missing_env",
      message:
        "Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) are not configured.",
    };
  }

  try {
    const supabase = await createClient();
    let {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    const demoEmail = process.env.DEMO_AUTO_SIGNIN_EMAIL?.trim();
    const demoPassword = process.env.DEMO_AUTO_SIGNIN_PASSWORD?.trim();

    if ((userError || !user) && demoEmail && demoPassword) {
      const signInRes = await supabase.auth.signInWithPassword({
        email: demoEmail,
        password: demoPassword,
      });
      user = signInRes.data.user;
      userError = signInRes.error;
    }

    if (userError || !user) {
      return {
        ok: false,
        reason: "unauthenticated",
        message: "Sign in to access this institute workspace.",
      };
    }

    const { data: membership, error: memberError } = await supabase
      .from("workspace_members")
      .select("workspace_id, role, workspaces(name, timezone)")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (memberError || !membership) {
      return {
        ok: false,
        reason: "no_workspace",
        message:
          "Your account is signed in, but is not assigned to any institute workspace in workspace_members.",
      };
    }

    const ws = membership.workspaces as unknown as {
      name: string;
      timezone: string;
    } | null;

    return {
      ok: true,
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
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      (err as { digest?: string }).digest === "DYNAMIC_SERVER_USAGE"
    ) {
      throw err;
    }
    console.error("[Session Error]", err);
    return {
      ok: false,
      reason: "error",
      message: "Unable to verify session with Supabase. Check project URL and keys.",
    };
  }
}

/**
 * Resolve authenticated user and their workspace membership for API route handlers.
 * Throws AuthError (401/403/503) handled by handleApiError().
 */
export async function requireApiSession(
  allowedRoles?: WorkspaceRole[]
): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  session: WorkspaceSession;
}> {
  const result = await getOptionalPageSession();

  if (!result.ok) {
    if (result.reason === "missing_env" || result.reason === "error") {
      throw new AuthError(result.message, 503);
    }
    if (result.reason === "no_workspace") {
      throw new AuthError(result.message, 403);
    }
    throw new AuthError(result.message, 401);
  }

  if (allowedRoles && !allowedRoles.includes(result.session.role)) {
    throw new AuthError(
      `Insufficient permissions: requires ${allowedRoles.join(" or ")}`,
      403
    );
  }

  return {
    supabase: result.supabase,
    session: result.session,
  };
}

/**
 * Server Component helper: redirects to /login if unauthenticated.
 */
export async function requirePageSession(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  session: WorkspaceSession;
}> {
  const result = await getOptionalPageSession();
  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      redirect("/login");
    }
    throw new AuthError(result.message, 503);
  }
  return {
    supabase: result.supabase,
    session: result.session,
  };
}
