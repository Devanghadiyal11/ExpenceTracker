import { NextResponse } from "next/server";
import { revokeCurrentSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST() {
  try {
    await revokeCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
