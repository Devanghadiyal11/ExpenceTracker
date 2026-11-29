import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  listFriendsAndRequests,
  sendFriendRequest,
} from "@/services/friend.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET() {
  try {
    const user = await requireAuth();
    const db = await getDb();
    const data = await listFriendsAndRequests(db, new ObjectId(user.id));
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const db = await getDb();
    const result = await sendFriendRequest(db, new ObjectId(user.id), {
      targetUserId: body.targetUserId,
      friendId: body.friendId,
      mobileNumber: body.mobileNumber,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
