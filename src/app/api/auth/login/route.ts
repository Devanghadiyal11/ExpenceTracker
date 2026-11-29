import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { loginSchema } from "@/lib/validations/schemas";
import { authenticateUser } from "@/services/user.service";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rl = checkRateLimit(`login:${ip}`, 20, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many login attempts. Retry in ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const db = await getDb();
    const user = await authenticateUser(db, {
      mobileNumber: parsed.mobileNumber,
      password: parsed.password,
    });

    const { rawToken, expiresAt } = await createSession(
      new ObjectId(user.id),
      parsed.rememberMe
    );
    await setSessionCookie(rawToken, expiresAt);

    return NextResponse.json({ user });
  } catch (error) {
    return handleApiError(error);
  }
}
