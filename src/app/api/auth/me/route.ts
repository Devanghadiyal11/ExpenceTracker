import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import {
  clearSessionCookie,
  getCurrentUser,
  requireAuth,
} from "@/lib/auth/session";
import { updateProfileSchema } from "@/lib/validations/schemas";
import { setUserActiveStatus, updateUserProfile } from "@/services/user.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    return NextResponse.json({ user });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const authUser = await requireAuth();
    const body = await request.json();
    const parsed = updateProfileSchema.parse(body);

    const db = await getDb();
    const updated = await updateUserProfile(db, new ObjectId(authUser.id), {
      fullName: parsed.fullName,
      email: parsed.email || undefined,
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  try {
    const authUser = await requireAuth();
    const db = await getDb();
    await setUserActiveStatus(db, new ObjectId(authUser.id), false);
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
