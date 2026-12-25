import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DbConfigError, query } from "@/lib/db/pool";

export type WorkspaceRole = "admin" | "staff";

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

export const SESSION_COOKIE_NAME = "classdesk_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new DbConfigError(
      "AUTH_SECRET is not configured in production environment variables."
    );
  }
  return "classdesk-local-dev-secret";
}

export function createSessionToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ userId, exp })).toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { userId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { userId?: string; exp?: number };
    if (!parsed.userId || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { userId: parsed.userId };
  } catch {
    return null;
  }
}

export type PageSessionResult =
  | { ok: true; session: WorkspaceSession }
  | {
      ok: false;
      reason: "unauthenticated" | "no_workspace" | "error";
      message: string;
    };

async function loadWorkspaceSessionByUserId(
  userId: string
): Promise<PageSessionResult> {
  const { rows } = await query<{
    user_id: string;
    email: string;
    workspace_id: string;
    role: WorkspaceRole;
    workspace_name: string;
    timezone: string;
  }>(
    `SELECT u.id AS user_id, u.email, wm.workspace_id, wm.role,
            w.name AS workspace_name, w.timezone
     FROM public.users u
     JOIN public.workspace_members wm ON wm.user_id = u.id
     JOIN public.workspaces w ON w.id = wm.workspace_id
     WHERE u.id = $1 AND u.active = true
     LIMIT 1`,
    [userId]
  );

  const row = rows[0];
  if (!row) {
    return {
      ok: false,
      reason: "no_workspace",
      message:
        "Account is not assigned to any active institute workspace in workspace_members.",
    };
  }

  return {
    ok: true,
    session: {
      userId: row.user_id,
      email: row.email,
      workspaceId: row.workspace_id,
      workspaceName: row.workspace_name,
      timezone: row.timezone,
      role: row.role,
    },
  };
}

export async function getOptionalPageSession(): Promise<PageSessionResult> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (token) {
      const verified = verifySessionToken(token);
      if (verified) {
        return await loadWorkspaceSessionByUserId(verified.userId);
      }
    }

    const demoEmail = process.env.DEMO_AUTO_SIGNIN_EMAIL?.trim().toLowerCase();
    if (demoEmail) {
      const { rows } = await query<{ id: string }>(
        "SELECT id FROM public.users WHERE lower(email) = $1 AND active = true LIMIT 1",
        [demoEmail]
      );
      if (rows[0]) {
        return await loadWorkspaceSessionByUserId(rows[0].id);
      }
    }

    return {
      ok: false,
      reason: "unauthenticated",
      message: "Sign in to access this institute workspace.",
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
    if (err instanceof DbConfigError) {
      return {
        ok: false,
        reason: "error",
        message: err.message,
      };
    }
    console.error("[Session Error]", err);
    return {
      ok: false,
      reason: "error",
      message: "Unable to connect to Neon PostgreSQL database.",
    };
  }
}

export async function requireApiSession(
  allowedRoles?: WorkspaceRole[]
): Promise<{ session: WorkspaceSession }> {
  const result = await getOptionalPageSession();

  if (!result.ok) {
    if (result.reason === "error") throw new AuthError(result.message, 503);
    if (result.reason === "no_workspace")
      throw new AuthError(result.message, 403);
    throw new AuthError(result.message, 401);
  }

  if (allowedRoles && !allowedRoles.includes(result.session.role)) {
    throw new AuthError(
      `Insufficient permissions: requires ${allowedRoles.join(" or ")}`,
      403
    );
  }

  return { session: result.session };
}

export async function requirePageSession(): Promise<{
  session: WorkspaceSession;
}> {
  const result = await getOptionalPageSession();
  if (!result.ok) {
    if (result.reason === "unauthenticated") {
      redirect("/login");
    }
    throw new AuthError(result.message, 503);
  }
  return { session: result.session };
}
