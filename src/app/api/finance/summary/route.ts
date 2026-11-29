import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { getPersonalFinancialSummary } from "@/services/finance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const month =
      searchParams.get("month") || new Date().toISOString().slice(0, 7);
    const db = await getDb();
    const summary = await getPersonalFinancialSummary(
      db,
      new ObjectId(user.id),
      month
    );
    return NextResponse.json(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
