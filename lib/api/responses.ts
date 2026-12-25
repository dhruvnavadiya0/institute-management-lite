import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth/session";
import { DbError } from "@/lib/db/sqlite";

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
  details?: string;
}

export function handleApiError(err: unknown) {
  if (err instanceof AuthError) {
    return jsonError(err.message, err.status);
  }

  if (err instanceof ZodError) {
    return jsonError(
      "Validation failed",
      400,
      err.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      }))
    );
  }

  if (err instanceof SyntaxError) {
    return jsonError("Invalid JSON request body", 400);
  }

  if (err instanceof DbError) {
    const status =
      err.code === "23505"
        ? 409
        : err.code === "23503"
          ? 404
          : err.code === "42501"
            ? 403
            : 400;
    return jsonError(err.message, status);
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
      case "PGRST116":
        return jsonError("Record not found", 404);
      default:
        break;
    }
  }

  console.error("[API Error]", err);
  return jsonError("Internal server error", 500);
}
