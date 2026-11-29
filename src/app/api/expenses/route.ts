import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { expenseSchema } from "@/lib/validations/schemas";
import { createExpense, listUserExpenses } from "@/services/expense.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const groupId = searchParams.get("groupId") || undefined;
    const friendId = searchParams.get("friendId") || undefined;
    const category = searchParams.get("category") || undefined;
    const month = searchParams.get("month") || undefined;

    const db = await getDb();
    const expenses = await listUserExpenses(db, new ObjectId(user.id), {
      groupId,
      friendId,
      category,
      month,
    });
    return NextResponse.json({ expenses });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = expenseSchema.parse(body);

    const expense = await createExpense(new ObjectId(user.id), parsed);
    return NextResponse.json({ expense }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
