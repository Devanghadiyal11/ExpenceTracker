import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { personalExpenseSchema } from "@/lib/validations/schemas";
import {
  createPersonalExpense,
  deletePersonalExpense,
  listPersonalExpenses,
} from "@/services/finance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month") || undefined;
    const db = await getDb();
    const items = await listPersonalExpenses(db, new ObjectId(user.id), month);
    return NextResponse.json({ personalExpenses: items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = personalExpenseSchema.parse(body);
    const db = await getDb();
    const created = await createPersonalExpense(db, new ObjectId(user.id), parsed);
    return NextResponse.json({ personalExpense: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    const db = await getDb();
    await deletePersonalExpense(db, new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
