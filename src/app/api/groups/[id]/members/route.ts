import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  addGroupMember,
  leaveGroup,
  removeGroupMember,
  transferGroupOwnership,
} from "@/services/group.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const db = await getDb();

    await addGroupMember(db, id, user.id, {
      userId: body.userId,
      friendId: body.friendId,
    });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const db = await getDb();

    await transferGroupOwnership(db, id, user.id, body.newAdminUserId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const isSelf = searchParams.get("self") === "true";
    const targetUserId = searchParams.get("userId") || "";
    const db = await getDb();

    if (isSelf) {
      await leaveGroup(db, id, user.id);
    } else {
      await removeGroupMember(db, id, user.id, targetUserId);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
