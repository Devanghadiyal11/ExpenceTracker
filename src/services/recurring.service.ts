import { ObjectId, type Db } from "mongodb";
import { getCollections, withTransaction } from "@/lib/mongodb/client";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import {
  calculateEqualSplit,
  computeExpenseShares,
  validateAndNormalizePayers,
} from "@/lib/calculations/split";
import { createNotificationsForUsers } from "./notification.service";
import { recordAuditLog } from "./audit.service";
import type { RecurringFrequency, SplitType } from "@/types";

function advanceDate(date: Date, frequency: RecurringFrequency): Date {
  const next = new Date(date.getTime());
  if (frequency === "weekly") {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (frequency === "monthly") {
    next.setUTCMonth(next.getUTCMonth() + 1);
  } else if (frequency === "quarterly") {
    next.setUTCMonth(next.getUTCMonth() + 3);
  } else {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  }
  return next;
}

function formatPeriodKey(date: Date, frequency: RecurringFrequency): string {
  const iso = date.toISOString();
  if (frequency === "monthly" || frequency === "quarterly") {
    return iso.slice(0, 7); // YYYY-MM
  }
  if (frequency === "yearly") {
    return iso.slice(0, 4); // YYYY
  }
  return iso.slice(0, 10); // YYYY-MM-DD for weekly
}

export async function createRecurringExpense(
  actorId: ObjectId,
  input: {
    groupId: string;
    title: string;
    description?: string;
    category: string;
    amountRupees: number | string;
    currency?: string;
    frequency: RecurringFrequency;
    startDate: string;
    endDate?: string | null;
    dueDayOfMonth?: number;
    reminderDaysBefore?: number;
    requireReview?: boolean;
    splitType: SplitType;
    paidBy: { userId: string; amountRupees: number | string }[];
    participants: {
      userId: string;
      shareRupees?: number | string;
      percentage?: number;
    }[];
  }
) {
  return withTransaction(async (session, db) => {
    const { group } = await requireGroupMember(
      db,
      input.groupId,
      actorId.toHexString()
    );

    const amountPaise = rupeesToPaise(input.amountRupees);
    const paidBy = validateAndNormalizePayers(
      amountPaise,
      input.paidBy.map((p) => ({
        userId: p.userId,
        amountPaise: rupeesToPaise(p.amountRupees),
      }))
    );
    const participants = computeExpenseShares(
      input.splitType,
      amountPaise,
      input.participants.map((p) => ({
        userId: p.userId,
        sharePaise:
          p.shareRupees !== undefined && p.shareRupees !== ""
            ? rupeesToPaise(p.shareRupees)
            : undefined,
        percentage: p.percentage,
      }))
    );

    const now = new Date();
    const startDate = new Date(input.startDate);
    const endDate = input.endDate ? new Date(input.endDate) : undefined;
    const id = new ObjectId();

    const { recurringExpenses } = getCollections(db);
    await recurringExpenses.insertOne(
      {
        _id: id,
        groupId: group._id,
        title: input.title.trim(),
        description: input.description?.trim() || undefined,
        category: input.category.trim(),
        amountPaise,
        currency: (input.currency || group.currency || "INR").toUpperCase(),
        frequency: input.frequency,
        paidBy: paidBy.map((p) => ({
          userId: toObjectId(p.userId, "payer"),
          amountPaise: p.amountPaise,
        })),
        participants: participants.map((p) => ({
          userId: toObjectId(p.userId, "participant"),
          sharePaise: p.sharePaise,
          ...(p.percentage !== undefined ? { percentage: p.percentage } : {}),
        })),
        splitType: input.splitType,
        startDate,
        endDate,
        nextDueDate: startDate,
        dueDayOfMonth: input.dueDayOfMonth,
        reminderDaysBefore: input.reminderDaysBefore ?? 3,
        requireReview: input.requireReview ?? false,
        isActive: true,
        isCancelled: false,
        createdBy: actorId,
        createdAt: now,
        updatedAt: now,
      },
      { session }
    );

    await recordAuditLog(
      db,
      {
        actorId,
        groupId: group._id,
        action: "RECURRING_TEMPLATE_CREATED",
        entityType: "recurringExpense",
        entityId: id,
        newData: {
          title: input.title.trim(),
          frequency: input.frequency,
          amountPaise,
        },
      },
      session
    );

    return { id: id.toHexString() };
  });
}

export async function listRecurringExpenses(
  db: Db,
  userId: ObjectId,
  groupIdStr?: string
) {
  const { groupMembers, recurringExpenses, groups } = getCollections(db);
  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const groupIds = memberships.map((m) => m.groupId);
  if (groupIds.length === 0) return [];

  const filter: Record<string, unknown> = {
    groupId: groupIdStr
      ? toObjectId(groupIdStr, "groupId")
      : { $in: groupIds },
    isCancelled: { $ne: true },
  };

  const [docs, groupDocs] = await Promise.all([
    recurringExpenses.find(filter).sort({ nextDueDate: 1 }).toArray(),
    groups.find({ _id: { $in: groupIds } }).toArray(),
  ]);

  const groupMap = new Map(groupDocs.map((g) => [g._id.toHexString(), g.name]));

  return docs.map((r) => ({
    id: r._id.toHexString(),
    groupId: r.groupId.toHexString(),
    groupName: groupMap.get(r.groupId.toHexString()) ?? "Group",
    title: r.title,
    category: r.category,
    amountPaise: r.amountPaise,
    currency: r.currency,
    frequency: r.frequency,
    splitType: r.splitType,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate?.toISOString(),
    nextDueDate: r.nextDueDate.toISOString(),
    reminderDaysBefore: r.reminderDaysBefore ?? 3,
    isActive: r.isActive,
    createdBy: r.createdBy.toHexString(),
  }));
}

/**
 * Idempotently processes all due recurring expenses using recurringExpenseOccurrences
 * with a unique (recurringExpenseId, periodKey) index so duplicates are never created.
 */
export async function processDueRecurringExpenses(): Promise<{
  processedCount: number;
}> {
  const now = new Date();
  let processedCount = 0;

  await withTransaction(async (session, db) => {
    const {
      recurringExpenses,
      recurringExpenseOccurrences,
      expenses,
      groupMembers,
    } = getCollections(db);

    const dueDocs = await recurringExpenses
      .find(
        {
          isActive: true,
          isCancelled: { $ne: true },
          nextDueDate: { $lte: now },
        },
        { session }
      )
      .toArray();

    for (const r of dueDocs) {
      if (r.endDate && r.nextDueDate > r.endDate) {
        await recurringExpenses.updateOne(
          { _id: r._id },
          { $set: { isActive: false, updatedAt: now } },
          { session }
        );
        continue;
      }

      const periodKey = formatPeriodKey(r.nextDueDate, r.frequency);
      const existingOccurrence = await recurringExpenseOccurrences.findOne(
        { recurringExpenseId: r._id, periodKey },
        { session }
      );
      if (existingOccurrence) {
        continue;
      }

      const nextDue = advanceDate(r.nextDueDate, r.frequency);
      const lockRes = await recurringExpenses.updateOne(
        { _id: r._id, nextDueDate: r.nextDueDate, isActive: true },
        {
          $set: {
            nextDueDate: nextDue,
            isActive: r.endDate ? nextDue <= r.endDate : true,
            updatedAt: now,
          },
        },
        { session }
      );
      if (lockRes.modifiedCount === 0) continue;

      const expenseId = new ObjectId();
      const occurrenceId = new ObjectId();

      await recurringExpenseOccurrences.insertOne(
        {
          _id: occurrenceId,
          recurringExpenseId: r._id,
          groupId: r.groupId,
          periodKey,
          expenseId,
          scheduledDate: r.nextDueDate,
          createdAt: now,
        },
        { session }
      );

      const members = await groupMembers
        .find({ groupId: r.groupId, status: "active" }, { session })
        .toArray();

      // For equal-split recurring bills (e.g. Room Rent), dynamically split among all currently active members
      const computedParticipants =
        r.splitType === "equal" && members.length > 0
          ? calculateEqualSplit(
              r.amountPaise,
              members.map((m) => m.userId.toHexString())
            ).map((s) => ({
              userId: new ObjectId(s.userId),
              sharePaise: s.sharePaise,
            }))
          : r.participants;

      await expenses.insertOne(
        {
          _id: expenseId,
          groupId: r.groupId,
          title: r.title,
          description: r.description || `Recurring (${r.frequency})`,
          category: r.category,
          totalAmountPaise: r.amountPaise,
          currency: r.currency,
          paidBy: r.paidBy,
          participants: computedParticipants,
          splitType: r.splitType,
          expenseDate: r.nextDueDate,
          dueDate: r.nextDueDate,
          billStatus: "pending",
          billPaidAmountPaise: 0,
          isRecurring: true,
          recurringExpenseId: r._id,
          occurrenceId,
          createdBy: r.createdBy,
          createdAt: now,
          updatedAt: now,
          status: "active",
        },
        { session }
      );

      await createNotificationsForUsers(
        db,
        members.map((m) => m.userId),
        new ObjectId(), // notify all active members including creator
        {
          type: "recurring_generated",
          title: "Recurring Bill Generated",
          message: `${r.title} (₹${(r.amountPaise / 100).toFixed(
            2
          )}) generated for ${periodKey}.`,
          relatedEntityId: expenseId,
        },
        session
      );

      await recordAuditLog(
        db,
        {
          actorId: r.createdBy,
          groupId: r.groupId,
          action: "RECURRING_EXPENSE_GENERATED",
          entityType: "expense",
          entityId: expenseId,
          newData: {
            recurringId: r._id.toHexString(),
            periodKey,
            amountPaise: r.amountPaise,
          },
        },
        session
      );

      processedCount++;
    }
  });

  return { processedCount };
}
