import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { toObjectId } from "@/lib/permissions/access";
import {
  removeFriend,
  respondToFriendRequest,
} from "@/services/friend.service";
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
    const result = await respondToFriendRequest(
      db,
      new ObjectId(user.id),
      toObjectId(id, "friendshipId"),
      action
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const db = await getDb();
    await removeFriend(
      db,
      new ObjectId(user.id),
      toObjectId(id, "friendshipId")
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
