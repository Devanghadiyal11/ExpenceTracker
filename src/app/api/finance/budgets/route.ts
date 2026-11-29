import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { personalBudgetSchema } from "@/lib/validations/schemas";
import {
  deletePersonalBudget,
  upsertPersonalBudget,
} from "@/services/finance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = personalBudgetSchema.parse(body);
    const db = await getDb();
    await upsertPersonalBudget(db, new ObjectId(user.id), parsed);
    return NextResponse.json({ ok: true }, { status: 201 });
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
    await deletePersonalBudget(db, new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
