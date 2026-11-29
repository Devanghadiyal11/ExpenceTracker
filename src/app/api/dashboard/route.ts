import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { getUserFinancialOverview } from "@/services/balance.service";
import {
  listPendingGroupInvitations,
  listUserGroups,
} from "@/services/group.service";
import { listUserExpenses } from "@/services/expense.service";
import { listFriendsAndRequests } from "@/services/friend.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET() {
  try {
    const user = await requireAuth();
    const userId = new ObjectId(user.id);
    const db = await getDb();

    const [overview, groups, invitations, recentExpenses, friendData] =
      await Promise.all([
        getUserFinancialOverview(db, userId),
        listUserGroups(db, userId),
        listPendingGroupInvitations(db, userId),
        listUserExpenses(db, userId, { limit: 6 }),
        listFriendsAndRequests(db, userId),
      ]);

    return NextResponse.json({
      user,
      overview,
      groups,
      invitations,
      recentExpenses,
      friends: friendData.friends,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
