import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  getDirectFriendBalance,
  getGroupBalancesAndInstructions,
  getUserFinancialOverview,
} from "@/services/balance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const groupId = searchParams.get("groupId");
    const friendId = searchParams.get("friendId");
    const db = await getDb();

    if (groupId) {
      const data = await getGroupBalancesAndInstructions(db, groupId, user.id);
      return NextResponse.json(data);
    }

    if (friendId) {
      const data = await getDirectFriendBalance(
        db,
        new ObjectId(user.id),
        friendId
      );
      return NextResponse.json(data);
    }

    const overview = await getUserFinancialOverview(db, new ObjectId(user.id));
    return NextResponse.json(overview);
  } catch (error) {
    return handleApiError(error);
  }
}
