import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { getExpenseReports } from "@/services/report.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    const groupId = searchParams.get("groupId") || undefined;
    const category = searchParams.get("category") || undefined;

    const db = await getDb();
    const report = await getExpenseReports(db, new ObjectId(user.id), {
      startDate,
      endDate,
      groupId,
      category,
    });
    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error);
  }
}
