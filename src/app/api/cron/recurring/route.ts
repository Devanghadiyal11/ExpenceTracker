import { NextResponse } from "next/server";
import { processDueRecurringExpenses } from "@/services/recurring.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const authHeader = request.headers.get("authorization");
    if (!secret || authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = await processDueRecurringExpenses();
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
