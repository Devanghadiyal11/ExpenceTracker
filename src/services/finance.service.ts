import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import type {
  IncomeCategory,
  IncomeFrequency,
  IncomeStatus,
  IncomeVisibility,
} from "@/types";

export async function createIncome(
  db: Db,
  userId: ObjectId,
  input: {
    sourceName: string;
    category: IncomeCategory;
    amountRupees: number | string;
    frequency: IncomeFrequency;
    status: IncomeStatus;
    expectedDate: string;
    receivedDate?: string | null;
    description?: string;
    visibility?: IncomeVisibility;
    sharedWithGroupIds?: string[];
  }
) {
  const { incomes, groupMembers } = getCollections(db);
  const amountPaise = rupeesToPaise(input.amountRupees);
  if (amountPaise <= 0) {
    throw new AuthError("Income amount must be greater than zero", 400);
  }

  const expectedDate = new Date(input.expectedDate);
  const effectiveMonth = expectedDate.toISOString().slice(0, 7);
  const receivedDate = input.receivedDate ? new Date(input.receivedDate) : undefined;
  const visibility: IncomeVisibility = input.visibility || "private";

  let sharedGroupOids: ObjectId[] = [];
  if (visibility === "shared" && input.sharedWithGroupIds?.length) {
    const requested = input.sharedWithGroupIds
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    if (requested.length > 0) {
      const memberships = await groupMembers
        .find({
          userId,
          groupId: { $in: requested },
          status: "active",
        })
        .toArray();
      sharedGroupOids = memberships.map((m) => m.groupId);
    }
  }

  const now = new Date();
  const id = new ObjectId();
  await incomes.insertOne({
    _id: id,
    userId,
    sourceName: input.sourceName.trim(),
    category: input.category,
    amountPaise,
    currency: "INR",
    frequency: input.frequency,
    status: input.status,
    expectedDate,
    ...(receivedDate ? { receivedDate } : {}),
    effectiveMonth,
    description: input.description?.trim() || undefined,
    visibility,
    ...(sharedGroupOids.length > 0 ? { sharedWithGroupIds: sharedGroupOids } : {}),
    createdAt: now,
    updatedAt: now,
  });

  return { id: id.toHexString(), effectiveMonth, amountPaise };
}

export async function updateIncome(
  db: Db,
  userId: ObjectId,
  incomeIdStr: string,
  input: {
    sourceName?: string;
    category?: IncomeCategory;
    amountRupees?: number | string;
    frequency?: IncomeFrequency;
    status?: IncomeStatus;
    expectedDate?: string;
    receivedDate?: string | null;
    description?: string;
    visibility?: IncomeVisibility;
    sharedWithGroupIds?: string[];
    preserveHistory?: boolean;
  }
) {
  const incomeId = toObjectId(incomeIdStr, "incomeId");
  const { incomes, groupMembers } = getCollections(db);

  const existing = await incomes.findOne({ _id: incomeId });
  if (!existing) throw new AuthError("Income record not found", 404);
  if (!existing.userId.equals(userId)) {
    throw new AuthError("You can only modify your own income records", 403);
  }

  // If updating salary/income for a new month or preserveHistory=true, create a new historical record
  const nextExpectedDate = input.expectedDate
    ? new Date(input.expectedDate)
    : existing.expectedDate;
  const nextMonth = nextExpectedDate.toISOString().slice(0, 7);

  if (
    input.preserveHistory ||
    (input.amountRupees !== undefined && nextMonth !== existing.effectiveMonth)
  ) {
    return createIncome(db, userId, {
      sourceName: input.sourceName ?? existing.sourceName,
      category: input.category ?? existing.category,
      amountRupees:
        input.amountRupees ?? (existing.amountPaise / 100).toFixed(2),
      frequency: input.frequency ?? existing.frequency,
      status: input.status ?? existing.status,
      expectedDate: nextExpectedDate.toISOString().slice(0, 10),
      receivedDate: input.receivedDate,
      description: input.description ?? existing.description,
      visibility: input.visibility ?? existing.visibility,
      sharedWithGroupIds:
        input.sharedWithGroupIds ??
        existing.sharedWithGroupIds?.map((id) => id.toHexString()),
    });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (input.sourceName !== undefined) updates.sourceName = input.sourceName.trim();
  if (input.category !== undefined) updates.category = input.category;
  if (input.amountRupees !== undefined) {
    const p = rupeesToPaise(input.amountRupees);
    if (p <= 0) throw new AuthError("Amount must be positive", 400);
    updates.amountPaise = p;
  }
  if (input.frequency !== undefined) updates.frequency = input.frequency;
  if (input.status !== undefined) updates.status = input.status;
  if (input.expectedDate !== undefined) {
    updates.expectedDate = nextExpectedDate;
    updates.effectiveMonth = nextMonth;
  }
  if (input.receivedDate !== undefined) {
    updates.receivedDate = input.receivedDate
      ? new Date(input.receivedDate)
      : undefined;
  }
  if (input.description !== undefined) {
    updates.description = input.description.trim() || undefined;
  }
  if (input.visibility !== undefined) {
    updates.visibility = input.visibility;
    if (input.visibility === "private") {
      updates.sharedWithGroupIds = [];
    }
  }
  if (input.sharedWithGroupIds !== undefined) {
    const requested = input.sharedWithGroupIds
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    const memberships =
      requested.length > 0
        ? await groupMembers
            .find({ userId, groupId: { $in: requested }, status: "active" })
            .toArray()
        : [];
    updates.sharedWithGroupIds = memberships.map((m) => m.groupId);
  }

  await incomes.updateOne({ _id: incomeId }, { $set: updates });
  return { id: incomeIdStr };
}

export async function deleteIncome(
  db: Db,
  userId: ObjectId,
  incomeIdStr: string
) {
  const incomeId = toObjectId(incomeIdStr, "incomeId");
  const { incomes } = getCollections(db);
  const existing = await incomes.findOne({ _id: incomeId });
  if (!existing) throw new AuthError("Income record not found", 404);
  if (!existing.userId.equals(userId)) {
    throw new AuthError("Only the owner can delete this income record", 403);
  }
  await incomes.deleteOne({ _id: incomeId });
}

export async function listUserIncomes(
  db: Db,
  userId: ObjectId,
  month?: string
) {
  const { incomes } = getCollections(db);
  const filter: Record<string, unknown> = { userId };
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    filter.effectiveMonth = month;
  }

  const docs = await incomes
    .find(filter)
    .sort({ expectedDate: -1, createdAt: -1 })
    .toArray();

  return docs.map((d) => ({
    id: d._id.toHexString(),
    sourceName: d.sourceName,
    category: d.category,
    amountPaise: d.amountPaise,
    currency: d.currency,
    frequency: d.frequency,
    status: d.status,
    expectedDate: d.expectedDate.toISOString(),
    receivedDate: d.receivedDate?.toISOString(),
    effectiveMonth: d.effectiveMonth,
    description: d.description,
    visibility: d.visibility,
    sharedWithGroupIds: d.sharedWithGroupIds?.map((id) => id.toHexString()) ?? [],
    createdAt: d.createdAt.toISOString(),
  }));
}

/**
 * Returns ONLY explicitly shared incomes for a household.
 * Private incomes are NEVER returned, even to group admins.
 */
export async function getSharedHouseholdIncomes(
  db: Db,
  groupIdStr: string,
  actorIdStr: string,
  month?: string
) {
  const { group } = await requireGroupMember(db, groupIdStr, actorIdStr);
  const { incomes, users } = getCollections(db);

  const filter: Record<string, unknown> = {
    visibility: "shared",
    sharedWithGroupIds: group._id,
    status: { $ne: "cancelled" },
  };
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    filter.effectiveMonth = month;
  }

  const docs = await incomes.find(filter).toArray();
  if (docs.length === 0) return [];

  const userIds = Array.from(new Set(docs.map((d) => d.userId.toHexString()))).map(
    (id) => new ObjectId(id)
  );
  const userDocs = await users.find({ _id: { $in: userIds } }).toArray();
  const nameMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  // Aggregate shared income per member
  const byMember = new Map<
    string,
    { userId: string; fullName: string; totalSharedIncomePaise: number }
  >();
  for (const d of docs) {
    const uid = d.userId.toHexString();
    const cur = byMember.get(uid) ?? {
      userId: uid,
      fullName: nameMap.get(uid) ?? "Roommate",
      totalSharedIncomePaise: 0,
    };
    cur.totalSharedIncomePaise += d.amountPaise;
    byMember.set(uid, cur);
  }

  return Array.from(byMember.values());
}

export async function createPersonalExpense(
  db: Db,
  userId: ObjectId,
  input: {
    title: string;
    category: string;
    amountRupees: number | string;
    expenseDate: string;
    isCommitment?: boolean;
    notes?: string;
  }
) {
  const { personalExpenses } = getCollections(db);
  const amountPaise = rupeesToPaise(input.amountRupees);
  if (amountPaise <= 0) {
    throw new AuthError("Amount must be greater than zero", 400);
  }

  const now = new Date();
  const id = new ObjectId();
  await personalExpenses.insertOne({
    _id: id,
    userId,
    title: input.title.trim(),
    category: input.category.trim(),
    amountPaise,
    expenseDate: new Date(input.expenseDate),
    isCommitment: Boolean(input.isCommitment),
    notes: input.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  });

  return { id: id.toHexString(), amountPaise };
}

export async function deletePersonalExpense(
  db: Db,
  userId: ObjectId,
  idStr: string
) {
  const id = toObjectId(idStr, "personalExpenseId");
  const { personalExpenses } = getCollections(db);
  const existing = await personalExpenses.findOne({ _id: id });
  if (!existing) throw new AuthError("Personal expense not found", 404);
  if (!existing.userId.equals(userId)) {
    throw new AuthError("Only the owner can delete this record", 403);
  }
  await personalExpenses.deleteOne({ _id: id });
}

export async function listPersonalExpenses(
  db: Db,
  userId: ObjectId,
  month?: string
) {
  const { personalExpenses } = getCollections(db);
  const filter: Record<string, unknown> = { userId };
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end = new Date(start.getTime());
    end.setUTCMonth(end.getUTCMonth() + 1);
    filter.expenseDate = { $gte: start, $lt: end };
  }

  const docs = await personalExpenses
    .find(filter)
    .sort({ expenseDate: -1, createdAt: -1 })
    .toArray();

  return docs.map((d) => ({
    id: d._id.toHexString(),
    title: d.title,
    category: d.category,
    amountPaise: d.amountPaise,
    expenseDate: d.expenseDate.toISOString(),
    isCommitment: d.isCommitment,
    notes: d.notes,
  }));
}

export async function upsertPersonalBudget(
  db: Db,
  userId: ObjectId,
  input: { month: string; category: string; limitRupees: number | string }
) {
  const { personalBudgets } = getCollections(db);
  const limitPaise = rupeesToPaise(input.limitRupees);
  if (limitPaise <= 0) {
    throw new AuthError("Budget limit must be greater than zero", 400);
  }
  const now = new Date();
  await personalBudgets.updateOne(
    { userId, month: input.month, category: input.category.trim() },
    {
      $set: { limitPaise, updatedAt: now },
      $setOnInsert: {
        _id: new ObjectId(),
        userId,
        month: input.month,
        category: input.category.trim(),
        createdAt: now,
      },
    },
    { upsert: true }
  );
}

export async function deletePersonalBudget(
  db: Db,
  userId: ObjectId,
  idStr: string
) {
  const id = toObjectId(idStr, "budgetId");
  const { personalBudgets } = getCollections(db);
  const existing = await personalBudgets.findOne({ _id: id });
  if (!existing) throw new AuthError("Budget not found", 404);
  if (!existing.userId.equals(userId)) {
    throw new AuthError("Forbidden", 403);
  }
  await personalBudgets.deleteOne({ _id: id });
}

export async function getPersonalFinancialSummary(
  db: Db,
  userId: ObjectId,
  month: string
) {
  const { incomes, expenses, settlements, personalExpenses, personalBudgets } =
    getCollections(db);

  const monthStart = new Date(`${month}-01T00:00:00.000Z`);
  const monthEnd = new Date(monthStart.getTime());
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);

  const [
    monthIncomes,
    sharedExps,
    monthPersonalExps,
    monthSettlements,
    monthBudgets,
  ] = await Promise.all([
    incomes.find({ userId, effectiveMonth: month }).toArray(),
    expenses
      .find({
        status: "active",
        "participants.userId": userId,
        expenseDate: { $gte: monthStart, $lt: monthEnd },
      })
      .toArray(),
    personalExpenses
      .find({
        userId,
        expenseDate: { $gte: monthStart, $lt: monthEnd },
      })
      .toArray(),
    settlements
      .find({
        fromUserId: userId,
        status: "completed",
        paidAt: { $gte: monthStart, $lt: monthEnd },
      })
      .toArray(),
    personalBudgets.find({ userId, month }).toArray(),
  ]);

  const expectedIncomePaise = monthIncomes
    .filter((i) => i.status !== "cancelled")
    .reduce((s, i) => s + i.amountPaise, 0);

  const receivedIncomePaise = monthIncomes
    .filter((i) => i.status === "received")
    .reduce((s, i) => s + i.amountPaise, 0);

  let sharedExpenseSharePaise = 0;
  let rentSharePaise = 0;
  let utilitiesSharePaise = 0;
  let groceriesSharePaise = 0;

  for (const e of sharedExps) {
    const myShare =
      e.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0;
    sharedExpenseSharePaise += myShare;
    if (/rent|accommodation/i.test(e.category)) rentSharePaise += myShare;
    else if (
      /electric|water|wi-?fi|internet|gas|maintenance|cleaning/i.test(e.category)
    )
      utilitiesSharePaise += myShare;
    else if (/grocer|food|household|supplies/i.test(e.category))
      groceriesSharePaise += myShare;
  }

  const personalExpensePaise = monthPersonalExps
    .filter((p) => !p.isCommitment)
    .reduce((s, p) => s + p.amountPaise, 0);

  const commitmentsPaise = monthPersonalExps
    .filter((p) => p.isCommitment)
    .reduce((s, p) => s + p.amountPaise, 0);

  const settlementsPaidPaise = monthSettlements.reduce(
    (s, st) => s + st.amountPaise,
    0
  );

  const totalOutflowPaise =
    personalExpensePaise + sharedExpenseSharePaise + commitmentsPaise;
  const savingsEstimatePaise = receivedIncomePaise - totalOutflowPaise;
  const remainingAvailablePaise = savingsEstimatePaise - settlementsPaidPaise;

  const pct = (part: number) =>
    receivedIncomePaise > 0
      ? Number(((part / receivedIncomePaise) * 100).toFixed(1))
      : null;

  const savingsRatePercent = pct(savingsEstimatePaise);
  const expenseToIncomeRatioPercent = pct(totalOutflowPaise);

  // Budget comparisons
  const budgetStatuses = monthBudgets.map((b) => {
    let spentPaise = 0;
    const catLower = b.category.toLowerCase();
    if (catLower === "total") {
      spentPaise = totalOutflowPaise;
    } else if (/rent/.test(catLower)) {
      spentPaise = rentSharePaise;
    } else if (/utilit/.test(catLower)) {
      spentPaise = utilitiesSharePaise;
    } else if (/grocer/.test(catLower)) {
      spentPaise = groceriesSharePaise;
    } else if (/personal/.test(catLower)) {
      spentPaise = personalExpensePaise;
    } else {
      spentPaise =
        monthPersonalExps
          .filter((p) => p.category.toLowerCase() === catLower)
          .reduce((s, p) => s + p.amountPaise, 0) +
        sharedExps
          .filter((e) => e.category.toLowerCase() === catLower)
          .reduce(
            (s, e) =>
              s +
              (e.participants.find((p) => p.userId.equals(userId))?.sharePaise ??
                0),
            0
          );
    }
    const percentUsed =
      b.limitPaise > 0 ? Math.round((spentPaise / b.limitPaise) * 100) : 0;
    return {
      id: b._id.toHexString(),
      category: b.category,
      limitPaise: b.limitPaise,
      spentPaise,
      percentUsed,
      exceeded: spentPaise > b.limitPaise,
    };
  });

  // 6-month trend
  const trendMonths: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(monthStart.getTime());
    d.setUTCMonth(d.getUTCMonth() - i);
    trendMonths.push(d.toISOString().slice(0, 7));
  }

  const trendStart = new Date(`${trendMonths[0]}-01T00:00:00.000Z`);
  const [trendIncomes, trendShared, trendPersonal] = await Promise.all([
    incomes
      .find({
        userId,
        effectiveMonth: { $in: trendMonths },
        status: "received",
      })
      .toArray(),
    expenses
      .find({
        status: "active",
        "participants.userId": userId,
        expenseDate: { $gte: trendStart, $lt: monthEnd },
      })
      .toArray(),
    personalExpenses
      .find({
        userId,
        expenseDate: { $gte: trendStart, $lt: monthEnd },
      })
      .toArray(),
  ]);

  const trend6Months = trendMonths.map((ym) => {
    const inc = trendIncomes
      .filter((i) => i.effectiveMonth === ym)
      .reduce((s, i) => s + i.amountPaise, 0);
    const sh = trendShared
      .filter((e) => e.expenseDate.toISOString().slice(0, 7) === ym)
      .reduce(
        (s, e) =>
          s +
          (e.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0),
        0
      );
    const pe = trendPersonal
      .filter((p) => p.expenseDate.toISOString().slice(0, 7) === ym)
      .reduce((s, p) => s + p.amountPaise, 0);
    const outflow = sh + pe;
    return {
      month: ym,
      receivedIncomePaise: inc,
      totalOutflowPaise: outflow,
      savingsEstimatePaise: inc - outflow,
    };
  });

  return {
    month,
    expectedIncomePaise,
    receivedIncomePaise,
    sharedExpenseSharePaise,
    rentSharePaise,
    utilitiesSharePaise,
    groceriesSharePaise,
    personalExpensePaise,
    commitmentsPaise,
    settlementsPaidPaise,
    totalOutflowPaise,
    savingsEstimatePaise,
    remainingAvailablePaise,
    savingsRatePercent,
    expenseToIncomeRatioPercent,
    incomePercentages: {
      rent: pct(rentSharePaise),
      utilities: pct(utilitiesSharePaise),
      groceries: pct(groceriesSharePaise),
      personal: pct(personalExpensePaise),
      commitments: pct(commitmentsPaise),
      saved: savingsRatePercent,
    },
    budgets: budgetStatuses,
    trend6Months,
  };
}
