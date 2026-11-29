import { ObjectId, type Db } from "mongodb";
import { getCollections, withTransaction } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import {
  computeExpenseShares,
  validateAndNormalizePayers,
} from "@/lib/calculations/split";
import { createNotificationsForUsers } from "./notification.service";
import { recordAuditLog } from "./audit.service";
import type { SplitType } from "@/types";

export interface ExpenseInput {
  groupId?: string | null;
  title: string;
  description?: string;
  category: string;
  totalAmountRupees: number | string;
  currency?: string;
  expenseDate?: string;
  dueDate?: string;
  billStatus?: "pending" | "partially_paid" | "paid" | "overdue";
  notes?: string;
  attachmentUrl?: string;
  splitType: SplitType;
  paidBy: { userId: string; amountRupees: number | string }[];
  participants: {
    userId: string;
    shareRupees?: number | string;
    percentage?: number;
  }[];
}

function buildValidatedExpenseFields(input: ExpenseInput) {
  const totalAmountPaise = rupeesToPaise(input.totalAmountRupees);
  if (totalAmountPaise <= 0) {
    throw new Error("Expense amount must be greater than zero.");
  }

  const paidByNormalized = validateAndNormalizePayers(
    totalAmountPaise,
    input.paidBy.map((p) => ({
      userId: p.userId,
      amountPaise: rupeesToPaise(p.amountRupees),
    }))
  );

  const sharesComputed = computeExpenseShares(
    input.splitType,
    totalAmountPaise,
    input.participants.map((p) => ({
      userId: p.userId,
      sharePaise:
        p.shareRupees !== undefined && p.shareRupees !== ""
          ? rupeesToPaise(p.shareRupees)
          : undefined,
      percentage: p.percentage,
    }))
  );

  return {
    totalAmountPaise,
    paidBy: paidByNormalized.map((p) => ({
      userId: toObjectId(p.userId, "payer userId"),
      amountPaise: p.amountPaise,
    })),
    participants: sharesComputed.map((s) => ({
      userId: toObjectId(s.userId, "participant userId"),
      sharePaise: s.sharePaise,
      ...(s.percentage !== undefined ? { percentage: s.percentage } : {}),
    })),
  };
}

export async function createExpense(actorId: ObjectId, input: ExpenseInput) {
  return withTransaction(async (session, db) => {
    const { expenses, groups, groupMembers } = getCollections(db);
    const validated = buildValidatedExpenseFields(input);

    let groupObjectId: ObjectId | undefined;
    let groupName: string | undefined;

    if (input.groupId) {
      const { group } = await requireGroupMember(
        db,
        input.groupId,
        actorId.toHexString()
      );
      groupObjectId = group._id;
      groupName = group.name;

      // Verify all payers and participants belong to the group (active members)
      const activeMembers = await groupMembers
        .find({ groupId: group._id, status: "active" }, { session })
        .toArray();
      const memberSet = new Set(activeMembers.map((m) => m.userId.toHexString()));

      for (const p of validated.paidBy) {
        if (!memberSet.has(p.userId.toHexString())) {
          throw new AuthError("All payers must be active members of the group", 400);
        }
      }
      for (const part of validated.participants) {
        if (!memberSet.has(part.userId.toHexString())) {
          throw new AuthError("All participants must be active members of the group", 400);
        }
      }
    } else {
      // Direct expense between friends: actor must be involved
      const involved = new Set([
        ...validated.paidBy.map((p) => p.userId.toHexString()),
        ...validated.participants.map((p) => p.userId.toHexString()),
      ]);
      if (!involved.has(actorId.toHexString())) {
        throw new AuthError("You must be a payer or participant in a direct expense", 403);
      }
      if (involved.size < 2) {
        throw new AuthError("Direct expense must involve at least two friends", 400);
      }
    }

    const now = new Date();
    const expenseId = new ObjectId();
    const expenseDate = input.expenseDate ? new Date(input.expenseDate) : now;

    const doc = {
      _id: expenseId,
      ...(groupObjectId ? { groupId: groupObjectId } : {}),
      title: input.title.trim(),
      description: input.description?.trim() || undefined,
      category: input.category.trim(),
      totalAmountPaise: validated.totalAmountPaise,
      currency: (input.currency || "INR").toUpperCase(),
      paidBy: validated.paidBy,
      participants: validated.participants,
      splitType: input.splitType,
      expenseDate,
      ...(input.dueDate ? { dueDate: new Date(input.dueDate) } : {}),
      ...(input.billStatus ? { billStatus: input.billStatus } : {}),
      notes: input.notes?.trim() || undefined,
      attachmentUrl: input.attachmentUrl || undefined,
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
      status: "active" as const,
    };

    await expenses.insertOne(doc, { session });

    if (groupObjectId) {
      await groups.updateOne(
        { _id: groupObjectId },
        { $set: { updatedAt: now } },
        { session }
      );
    }

    const notifyUserIds = Array.from(
      new Set([
        ...validated.paidBy.map((p) => p.userId.toHexString()),
        ...validated.participants.map((p) => p.userId.toHexString()),
      ])
    ).map((id) => new ObjectId(id));

    await createNotificationsForUsers(
      db,
      notifyUserIds,
      actorId,
      {
        type: "expense_added",
        title: "New Expense Added",
        message: `${doc.title} (₹${(doc.totalAmountPaise / 100).toFixed(2)})${
          groupName ? ` in ${groupName}` : ""
        }`,
        relatedEntityId: expenseId,
      },
      session
    );

    await recordAuditLog(
      db,
      {
        actorId,
        ...(groupObjectId ? { groupId: groupObjectId } : {}),
        action: "EXPENSE_CREATED",
        entityType: "expense",
        entityId: expenseId,
        newData: {
          title: doc.title,
          totalAmountPaise: doc.totalAmountPaise,
          groupId: groupObjectId?.toHexString(),
        },
      },
      session
    );

    return { id: expenseId.toHexString(), totalAmountPaise: doc.totalAmountPaise };
  });
}

export async function updateExpense(
  actorId: ObjectId,
  expenseIdStr: string,
  input: ExpenseInput
) {
  return withTransaction(async (session, db) => {
    const expenseId = toObjectId(expenseIdStr, "expenseId");
    const { expenses, groupMembers } = getCollections(db);

    const existing = await expenses.findOne(
      { _id: expenseId, status: "active" },
      { session }
    );
    if (!existing) throw new AuthError("Expense not found", 404);

    let isAuthorized = existing.createdBy.equals(actorId);
    if (existing.groupId && !isAuthorized) {
      const membership = await groupMembers.findOne(
        { groupId: existing.groupId, userId: actorId, status: "active" },
        { session }
      );
      if (membership?.role === "admin") isAuthorized = true;
    }

    if (!isAuthorized) {
      throw new AuthError("You do not have permission to edit this expense", 403);
    }

    const validated = buildValidatedExpenseFields(input);
    const now = new Date();

    await expenses.updateOne(
      { _id: expenseId },
      {
        $set: {
          title: input.title.trim(),
          description: input.description?.trim() || undefined,
          category: input.category.trim(),
          totalAmountPaise: validated.totalAmountPaise,
          paidBy: validated.paidBy,
          participants: validated.participants,
          splitType: input.splitType,
          expenseDate: input.expenseDate ? new Date(input.expenseDate) : existing.expenseDate,
          notes: input.notes?.trim() || undefined,
          attachmentUrl: input.attachmentUrl || undefined,
          updatedAt: now,
        },
      },
      { session }
    );

    const notifyUserIds = Array.from(
      new Set([
        ...validated.paidBy.map((p) => p.userId.toHexString()),
        ...validated.participants.map((p) => p.userId.toHexString()),
      ])
    ).map((id) => new ObjectId(id));

    await createNotificationsForUsers(
      db,
      notifyUserIds,
      actorId,
      {
        type: "expense_updated",
        title: "Expense Updated",
        message: `"${input.title.trim()}" was updated to ₹${(
          validated.totalAmountPaise / 100
        ).toFixed(2)}.`,
        relatedEntityId: expenseId,
      },
      session
    );

    await recordAuditLog(
      db,
      {
        actorId,
        ...(existing.groupId ? { groupId: existing.groupId } : {}),
        action: "EXPENSE_UPDATED",
        entityType: "expense",
        entityId: expenseId,
        previousData: {
          title: existing.title,
          totalAmountPaise: existing.totalAmountPaise,
        },
        newData: {
          title: input.title.trim(),
          totalAmountPaise: validated.totalAmountPaise,
        },
      },
      session
    );

    return { id: expenseId.toHexString(), totalAmountPaise: validated.totalAmountPaise };
  });
}

export async function deleteExpense(actorId: ObjectId, expenseIdStr: string) {
  return withTransaction(async (session, db) => {
    const expenseId = toObjectId(expenseIdStr, "expenseId");
    const { expenses } = getCollections(db);

    const existing = await expenses.findOne(
      { _id: expenseId, status: "active" },
      { session }
    );
    if (!existing) throw new AuthError("Expense not found", 404);

    if (!existing.createdBy.equals(actorId)) {
      throw new AuthError("Only the creator of this expense can delete it", 403);
    }

    await expenses.updateOne(
      { _id: expenseId },
      { $set: { status: "deleted", updatedAt: new Date() } },
      { session }
    );

    await recordAuditLog(
      db,
      {
        actorId,
        ...(existing.groupId ? { groupId: existing.groupId } : {}),
        action: "EXPENSE_DELETED",
        entityType: "expense",
        entityId: expenseId,
        previousData: {
          title: existing.title,
          totalAmountPaise: existing.totalAmountPaise,
        },
      },
      session
    );
  });
}

export async function recordBillPayment(
  actorId: ObjectId,
  expenseIdStr: string,
  input: {
    amountRupees: number | string;
    paymentMethod: "cash" | "upi" | "bank_transfer" | "other";
    paidAt?: string;
    referenceNumber?: string;
    attachmentUrl?: string;
  }
) {
  return withTransaction(async (session, db) => {
    const expenseId = toObjectId(expenseIdStr, "expenseId");
    const { expenses, groupMembers } = getCollections(db);

    const existing = await expenses.findOne(
      { _id: expenseId, status: "active" },
      { session }
    );
    if (!existing) throw new AuthError("Expense not found", 404);

    if (existing.groupId) {
      const m = await groupMembers.findOne(
        { groupId: existing.groupId, userId: actorId, status: "active" },
        { session }
      );
      if (!m) throw new AuthError("Forbidden", 403);
    }

    const amountPaise = rupeesToPaise(input.amountRupees);
    if (amountPaise <= 0) {
      throw new AuthError("Payment amount must be greater than zero", 400);
    }

    const prevPaid = existing.billPaidAmountPaise ?? 0;
    const newPaidTotal = prevPaid + amountPaise;
    const newStatus =
      newPaidTotal >= existing.totalAmountPaise ? "paid" : "partially_paid";

    const paymentRecord = {
      _id: new ObjectId(),
      paidByUserId: actorId,
      amountPaise,
      paymentMethod: input.paymentMethod,
      paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
      referenceNumber: input.referenceNumber?.trim() || undefined,
      attachmentUrl: input.attachmentUrl?.trim() || undefined,
    };

    await expenses.updateOne(
      { _id: expenseId },
      {
        $set: {
          billPaidAmountPaise: newPaidTotal,
          billStatus: newStatus,
          updatedAt: new Date(),
        },
        $push: { billPayments: paymentRecord },
      },
      { session }
    );

    await recordAuditLog(
      db,
      {
        actorId,
        ...(existing.groupId ? { groupId: existing.groupId } : {}),
        action: "BILL_PAYMENT_RECORDED",
        entityType: "expense",
        entityId: expenseId,
        previousData: {
          billStatus: existing.billStatus ?? "pending",
          billPaidAmountPaise: prevPaid,
        },
        newData: {
          billStatus: newStatus,
          billPaidAmountPaise: newPaidTotal,
          amountPaise,
        },
      },
      session
    );

    return { billStatus: newStatus, billPaidAmountPaise: newPaidTotal };
  });
}

export async function listUserExpenses(
  db: Db,
  userId: ObjectId,
  filters?: {
    groupId?: string;
    friendId?: string;
    category?: string;
    month?: string; // YYYY-MM
    limit?: number;
  }
) {
  const { expenses, groupMembers, groups, users } = getCollections(db);

  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const userGroupIds = memberships.map((m) => m.groupId);

  const query: Record<string, unknown> = { status: "active" };

  if (filters?.groupId) {
    const gId = toObjectId(filters.groupId, "groupId");
    if (!userGroupIds.some((id) => id.equals(gId))) {
      throw new AuthError("You do not have access to this group", 403);
    }
    query.groupId = gId;
  } else if (filters?.friendId) {
    const fId = toObjectId(filters.friendId, "friendId");
    query.groupId = { $exists: false };
    query.$and = [
      { $or: [{ "paidBy.userId": userId }, { "participants.userId": userId }] },
      { $or: [{ "paidBy.userId": fId }, { "participants.userId": fId }] },
    ];
  } else {
    query.$or = [
      { groupId: { $in: userGroupIds } },
      { "paidBy.userId": userId },
      { "participants.userId": userId },
    ];
  }

  if (filters?.category) {
    query.category = filters.category;
  }

  if (filters?.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const start = new Date(`${filters.month}-01T00:00:00.000Z`);
    const end = new Date(start.getTime());
    end.setUTCMonth(end.getUTCMonth() + 1);
    query.expenseDate = { $gte: start, $lt: end };
  }

  const docs = await expenses
    .find(query)
    .sort({ expenseDate: -1, createdAt: -1 })
    .limit(filters?.limit ?? 100)
    .toArray();

  // Hydrate group names and user names
  const allUserIds = new Set<string>();
  const allGroupIds = new Set<string>();
  for (const e of docs) {
    allUserIds.add(e.createdBy.toHexString());
    if (e.groupId) allGroupIds.add(e.groupId.toHexString());
    for (const p of e.paidBy) allUserIds.add(p.userId.toHexString());
    for (const part of e.participants) allUserIds.add(part.userId.toHexString());
  }

  const [userDocs, groupDocs] = await Promise.all([
    users
      .find({ _id: { $in: Array.from(allUserIds).map((id) => new ObjectId(id)) } })
      .toArray(),
    allGroupIds.size > 0
      ? groups
          .find({ _id: { $in: Array.from(allGroupIds).map((id) => new ObjectId(id)) } })
          .toArray()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));
  const groupMap = new Map(groupDocs.map((g) => [g._id.toHexString(), g.name]));

  return docs.map((e) => ({
    id: e._id.toHexString(),
    groupId: e.groupId?.toHexString(),
    groupName: e.groupId ? groupMap.get(e.groupId.toHexString()) : undefined,
    title: e.title,
    description: e.description,
    category: e.category,
    totalAmountPaise: e.totalAmountPaise,
    currency: e.currency,
    splitType: e.splitType,
    expenseDate: e.expenseDate.toISOString(),
    dueDate: e.dueDate?.toISOString(),
    billStatus: e.billStatus,
    billPaidAmountPaise: e.billPaidAmountPaise ?? 0,
    isRecurring: Boolean(e.isRecurring),
    notes: e.notes,
    attachmentUrl: e.attachmentUrl,
    createdBy: e.createdBy.toHexString(),
    createdByName: userMap.get(e.createdBy.toHexString()) ?? "Unknown",
    paidBy: e.paidBy.map((p) => ({
      userId: p.userId.toHexString(),
      fullName: userMap.get(p.userId.toHexString()) ?? "Unknown",
      amountPaise: p.amountPaise,
    })),
    participants: e.participants.map((p) => ({
      userId: p.userId.toHexString(),
      fullName: userMap.get(p.userId.toHexString()) ?? "Unknown",
      sharePaise: p.sharePaise,
      percentage: p.percentage,
    })),
    createdAt: e.createdAt.toISOString(),
  }));
}
