import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { getGroupDetails } from "@/services/group.service";
import { getGroupBalancesAndInstructions } from "@/services/balance.service";
import { listUserExpenses } from "@/services/expense.service";
import { listSettlements } from "@/services/settlement.service";
import { listRecurringExpenses } from "@/services/recurring.service";
import { listGroupDeposits } from "@/services/deposit.service";
import { listFriendsAndRequests } from "@/services/friend.service";
import {
  listGroupActivity,
  listGroupDisputes,
} from "@/services/transparency.service";
import { getSharedHouseholdIncomes } from "@/services/finance.service";
import { handleApiError } from "@/lib/utilities/api-response";

function shiftMonth(ym: string, delta: number): string {
  const d = new Date(`${ym}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id: groupId } = await context.params;
    const { searchParams } = new URL(request.url);
    const month =
      searchParams.get("month") || new Date().toISOString().slice(0, 7);
    const prevMonth = shiftMonth(month, -1);

    const userId = new ObjectId(user.id);
    const db = await getDb();

    const [
      group,
      balanceSummary,
      expenses,
      prevExpenses,
      settlements,
      recurringExpenses,
      deposits,
      friendData,
      activity,
      disputes,
      sharedIncomes,
    ] = await Promise.all([
      getGroupDetails(db, groupId, user.id),
      getGroupBalancesAndInstructions(db, groupId, user.id),
      listUserExpenses(db, userId, { groupId, month }),
      listUserExpenses(db, userId, { groupId, month: prevMonth }),
      listSettlements(db, userId, groupId),
      listRecurringExpenses(db, userId, groupId),
      listGroupDeposits(db, groupId, user.id),
      listFriendsAndRequests(db, userId),
      listGroupActivity(db, groupId, user.id),
      listGroupDisputes(db, groupId, user.id),
      getSharedHouseholdIncomes(db, groupId, user.id, month),
    ]);

    const prevMonthTotalPaise = prevExpenses.reduce(
      (s, e) => s + e.totalAmountPaise,
      0
    );

    return NextResponse.json({
      user,
      group,
      balances: balanceSummary.balances,
      instructions: balanceSummary.instructions,
      totalGroupExpensePaise: balanceSummary.totalGroupExpensePaise,
      expenses,
      prevMonthTotalPaise,
      settlements,
      recurringExpenses,
      deposits,
      friends: friendData.friends,
      activity,
      disputes,
      sharedIncomes,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
