import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { changePasswordSchema } from "@/lib/validations/schemas";
import { changeUserPassword } from "@/services/user.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = changePasswordSchema.parse(body);

    const db = await getDb();
    await changeUserPassword(
      db,
      new ObjectId(user.id),
      parsed.currentPassword,
      parsed.newPassword
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
