import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth/session";
import { DbConfigError } from "@/lib/db/pool";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    details !== undefined ? { error: message, details } : { error: message },
    { status }
  );
}

interface PgLikeError {
  code?: string;
  message?: string;
}

export function handleApiError(err: unknown) {
  if (err instanceof AuthError) {
    return jsonError(err.message, err.status);
  }

  if (err instanceof DbConfigError) {
    return jsonError(err.message, 503);
  }

  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message,
    }));
    const first = issues[0];
    const summary = first
      ? first.path
        ? `${first.path}: ${first.message}`
        : first.message
      : "Validation failed";
    return jsonError(summary, 400, issues);
  }

  if (err instanceof SyntaxError) {
    return jsonError("Invalid JSON request body", 400);
  }

  const pgErr = err as PgLikeError | null;
  if (pgErr && typeof pgErr === "object" && pgErr.code) {
    switch (pgErr.code) {
      case "23505":
        return jsonError(
          pgErr.message || "Duplicate or conflicting record",
          409
        );
      case "23503":
        return jsonError(
          pgErr.message || "Referenced record not found in workspace",
          404
        );
      case "22023":
      case "23514":
        return jsonError(pgErr.message || "Invalid request value", 400);
      case "42501":
        return jsonError(pgErr.message || "Forbidden", 403);
      default:
        break;
    }
  }

  console.error("[API Error]", err);
  return jsonError("Internal server error", 500);
}
