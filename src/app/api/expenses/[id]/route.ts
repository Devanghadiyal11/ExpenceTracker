import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireAuth } from "@/lib/auth/session";
import { expenseSchema } from "@/lib/validations/schemas";
import { deleteExpense, updateExpense } from "@/services/expense.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = expenseSchema.parse(body);

    const updated = await updateExpense(new ObjectId(user.id), id, parsed);
    return NextResponse.json({ expense: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    await deleteExpense(new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
