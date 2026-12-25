import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb, verifyPassword } from "@/lib/db/sqlite";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/responses";

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = loginSchema.parse(body);

    const db = getDb();
    const user = db
      .prepare("SELECT id, email, password_hash FROM users WHERE lower(email) = ?")
      .get(email.toLowerCase()) as
      | { id: string; email: string; password_hash: string }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      return jsonError("Invalid email or password", 401);
    }

    const token = createSessionToken(user.id);
    const res = NextResponse.json({ ok: true, email: user.email });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
