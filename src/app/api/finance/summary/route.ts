import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  getPersonalFinancialSummary,
  listPersonalExpenses,
  listUserIncomes,
} from "@/services/finance.service";
import { listUserGroups } from "@/services/group.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const userId = new ObjectId(user.id);
    const { searchParams } = new URL(request.url);
    const month =
      searchParams.get("month") || new Date().toISOString().slice(0, 7);
    const includeDetails = searchParams.get("includeDetails") === "true";

    const db = await getDb();
    if (!includeDetails) {
      const summary = await getPersonalFinancialSummary(db, userId, month);
      return NextResponse.json(summary);
    }

    const [summary, allIncomes, personalExpenses, households] = await Promise.all([
      getPersonalFinancialSummary(db, userId, month),
      listUserIncomes(db, userId),
      listPersonalExpenses(db, userId, month),
      listUserGroups(db, userId, "MONTHLY"),
    ]);

    const monthIncomes = allIncomes.filter((i) => i.effectiveMonth === month);

    return NextResponse.json({
      summary,
      monthIncomes,
      allIncomes,
      personalExpenses,
      households,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
