import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { respondToGroupInvitation } from "@/services/group.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const action = body.action === "accept" ? "accept" : "reject";

    const db = await getDb();
    const result = await respondToGroupInvitation(
      db,
      id,
      new ObjectId(user.id),
      action
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
