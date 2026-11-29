import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { getSharedHouseholdIncomes } from "@/services/finance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month") || undefined;
    const db = await getDb();
    const sharedIncomes = await getSharedHouseholdIncomes(
      db,
      id,
      user.id,
      month
    );
    return NextResponse.json({ sharedIncomes });
  } catch (error) {
    return handleApiError(error);
  }
}
