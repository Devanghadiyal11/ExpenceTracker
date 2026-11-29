import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollections, getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import { recurringExpenseSchema } from "@/lib/validations/schemas";
import {
  createRecurringExpense,
  listRecurringExpenses,
} from "@/services/recurring.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const groupId = searchParams.get("groupId") || undefined;
    const db = await getDb();
    const items = await listRecurringExpenses(db, new ObjectId(user.id), groupId);
    return NextResponse.json({ recurringExpenses: items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = recurringExpenseSchema.parse(body);

    const created = await createRecurringExpense(new ObjectId(user.id), parsed);
    return NextResponse.json({ recurringExpense: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const id = toObjectId(body.id, "recurringId");

    const db = await getDb();
    const { recurringExpenses, groupMembers } = getCollections(db);
    const doc = await recurringExpenses.findOne({ _id: id });
    if (!doc) {
      return NextResponse.json({ error: "Recurring expense not found" }, { status: 404 });
    }

    const membership = await groupMembers.findOne({
      groupId: doc.groupId,
      userId: new ObjectId(user.id),
      status: "active",
    });
    if (!membership) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const isActive =
      body.isActive !== undefined ? Boolean(body.isActive) : doc.isActive;
    const isCancelled = Boolean(body.isCancelled);
    const updates: Record<string, unknown> = {
      isActive: isCancelled ? false : isActive,
      ...(isCancelled ? { isCancelled: true } : {}),
      updatedAt: new Date(),
    };
    if (typeof body.title === "string" && body.title.trim()) {
      updates.title = body.title.trim();
    }
    if (typeof body.category === "string" && body.category.trim()) {
      updates.category = body.category.trim();
    }
    if (body.amountRupees !== undefined) {
      updates.amountPaise = rupeesToPaise(body.amountRupees);
    }
    if (body.frequency) {
      updates.frequency = body.frequency;
    }

    await recurringExpenses.updateOne({ _id: id }, { $set: updates });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const id = toObjectId(searchParams.get("id") || "", "recurringId");

    const db = await getDb();
    const { recurringExpenses } = getCollections(db);
    const doc = await recurringExpenses.findOne({ _id: id });
    if (!doc) {
      return NextResponse.json(
        { error: "Recurring expense not found" },
        { status: 404 }
      );
    }
    if (!doc.createdBy.equals(new ObjectId(user.id))) {
      return NextResponse.json(
        { error: "Only the creator can delete this recurring expense" },
        { status: 403 }
      );
    }

    await recurringExpenses.deleteOne({ _id: id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
