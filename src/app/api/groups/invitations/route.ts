import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { listPendingGroupInvitations } from "@/services/group.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET() {
  try {
    const user = await requireAuth();
    const db = await getDb();
    const invitations = await listPendingGroupInvitations(
      db,
      new ObjectId(user.id)
    );
    return NextResponse.json({ invitations });
  } catch (error) {
    return handleApiError(error);
  }
}
