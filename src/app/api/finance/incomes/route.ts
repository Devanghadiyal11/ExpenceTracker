import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { incomeSchema } from "@/lib/validations/schemas";
import {
  createIncome,
  deleteIncome,
  listUserIncomes,
  updateIncome,
} from "@/services/finance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month") || undefined;
    const db = await getDb();
    const incomes = await listUserIncomes(db, new ObjectId(user.id), month);
    return NextResponse.json({ incomes });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = incomeSchema.parse(body);
    const db = await getDb();
    const created = await createIncome(db, new ObjectId(user.id), parsed);
    return NextResponse.json({ income: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const db = await getDb();
    const updated = await updateIncome(
      db,
      new ObjectId(user.id),
      body.id,
      body
    );
    return NextResponse.json({ income: updated });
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
    await deleteIncome(db, new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
