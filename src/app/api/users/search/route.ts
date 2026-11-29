import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { findUserByFriendId, searchUsers } from "@/services/user.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const friendId = searchParams.get("friendId");
    const q = searchParams.get("q") || "";

    const db = await getDb();
    if (friendId) {
      const matched = await findUserByFriendId(
        db,
        friendId,
        new ObjectId(user.id)
      );
      return NextResponse.json({ user: matched });
    }

    const results = await searchUsers(db, q, new ObjectId(user.id));
    return NextResponse.json({ users: results });
  } catch (error) {
    return handleApiError(error);
  }
}
