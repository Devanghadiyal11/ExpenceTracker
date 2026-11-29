import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { signupSchema } from "@/lib/validations/schemas";
import { registerUser } from "@/services/user.service";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const rl = checkRateLimit(`signup:${ip}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many signup attempts. Retry in ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = signupSchema.parse(body);

    const db = await getDb();
    const user = await registerUser(db, {
      fullName: parsed.fullName,
      mobileNumber: parsed.mobileNumber,
      email: parsed.email || undefined,
      password: parsed.password,
    });

    const { rawToken, expiresAt } = await createSession(
      new ObjectId(user.id),
      false
    );
    await setSessionCookie(rawToken, expiresAt);

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
