import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { processDueRecurringExpenses } from "@/services/recurring.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST() {
  try {
    await requireAuth();
    const result = await processDueRecurringExpenses();
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
