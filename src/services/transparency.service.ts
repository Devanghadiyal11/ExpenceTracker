import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { createNotificationsForUsers } from "./notification.service";
import { recordAuditLog } from "./audit.service";

export async function listGroupActivity(
  db: Db,
  groupIdStr: string,
  userIdStr: string
) {
  const { group } = await requireGroupMember(db, groupIdStr, userIdStr);
  const { auditLogs, users } = getCollections(db);

  const logs = await auditLogs
    .find({ groupId: group._id })
    .sort({ createdAt: -1 })
    .limit(60)
    .toArray();

  const actorIds = Array.from(new Set(logs.map((l) => l.actorId.toHexString()))).map(
    (id) => new ObjectId(id)
  );
  const userDocs =
    actorIds.length > 0
      ? await users.find({ _id: { $in: actorIds } }).toArray()
      : [];
  const nameMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  return logs.map((l) => ({
    id: l._id.toHexString(),
    actorName: nameMap.get(l.actorId.toHexString()) ?? "Member",
    action: l.action,
    entityType: l.entityType,
    entityId: l.entityId.toHexString(),
    newData: l.newData,
    previousData: l.previousData,
    createdAt: l.createdAt.toISOString(),
  }));
}

export async function addExpenseComment(
  db: Db,
  actorId: ObjectId,
  expenseIdStr: string,
  message: string
) {
  const expenseId = toObjectId(expenseIdStr, "expenseId");
  const { expenses, expenseComments } = getCollections(db);

  const expense = await expenses.findOne({ _id: expenseId, status: "active" });
  if (!expense) throw new AuthError("Expense not found", 404);

  if (expense.groupId) {
    await requireGroupMember(
      db,
      expense.groupId.toHexString(),
      actorId.toHexString()
    );
  }

  const trimmed = message.trim();
  if (!trimmed) throw new AuthError("Comment cannot be empty", 400);

  const id = new ObjectId();
  await expenseComments.insertOne({
    _id: id,
    expenseId,
    groupId: expense.groupId,
    userId: actorId,
    message: trimmed,
    createdAt: new Date(),
  });

  return { id: id.toHexString() };
}

export async function deleteExpenseComment(
  db: Db,
  actorId: ObjectId,
  commentIdStr: string
): Promise<void> {
  const commentId = toObjectId(commentIdStr, "commentId");
  const { expenseComments } = getCollections(db);
  const existing = await expenseComments.findOne({ _id: commentId });
  if (!existing) throw new AuthError("Comment not found", 404);
  if (!existing.userId.equals(actorId)) {
    throw new AuthError("Only the author of this comment can delete it", 403);
  }
  await expenseComments.deleteOne({ _id: commentId });
}

export async function listExpenseComments(
  db: Db,
  expenseIdStr: string,
  actorIdStr: string
) {
  const expenseId = toObjectId(expenseIdStr, "expenseId");
  const { expenses, expenseComments, users } = getCollections(db);

  const expense = await expenses.findOne({ _id: expenseId });
  if (!expense) throw new AuthError("Expense not found", 404);

  if (expense.groupId) {
    await requireGroupMember(db, expense.groupId.toHexString(), actorIdStr);
  }

  const docs = await expenseComments
    .find({ expenseId })
    .sort({ createdAt: 1 })
    .toArray();
  const userIds = Array.from(new Set(docs.map((d) => d.userId.toHexString()))).map(
    (id) => new ObjectId(id)
  );
  const userDocs =
    userIds.length > 0
      ? await users.find({ _id: { $in: userIds } }).toArray()
      : [];
  const nameMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  return docs.map((d) => ({
    id: d._id.toHexString(),
    userId: d.userId.toHexString(),
    userName: nameMap.get(d.userId.toHexString()) ?? "Member",
    message: d.message,
    createdAt: d.createdAt.toISOString(),
  }));
}

export async function raiseExpenseDispute(
  db: Db,
  actorId: ObjectId,
  expenseIdStr: string,
  reason: string
) {
  const expenseId = toObjectId(expenseIdStr, "expenseId");
  const { expenses, expenseDisputes, groupMembers } = getCollections(db);

  const expense = await expenses.findOne({ _id: expenseId, status: "active" });
  if (!expense) throw new AuthError("Expense not found", 404);

  if (expense.groupId) {
    await requireGroupMember(
      db,
      expense.groupId.toHexString(),
      actorId.toHexString()
    );
  }

  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    throw new AuthError("Please provide a clear dispute reason", 400);
  }

  const id = new ObjectId();
  const now = new Date();

  await expenseDisputes.insertOne({
    _id: id,
    expenseId,
    groupId: expense.groupId,
    raisedBy: actorId,
    reason: trimmed,
    status: "open",
    createdAt: now,
    updatedAt: now,
  });

  if (expense.groupId) {
    const members = await groupMembers
      .find({ groupId: expense.groupId, status: "active" })
      .toArray();
    await createNotificationsForUsers(
      db,
      members.map((m) => m.userId),
      actorId,
      {
        type: "expense_disputed",
        title: "Expense Disputed",
        message: `A dispute was raised on "${expense.title}": ${trimmed}`,
        relatedEntityId: expenseId,
      }
    );
  }

  await recordAuditLog(db, {
    actorId,
    groupId: expense.groupId,
    action: "EXPENSE_DISPUTE_RAISED",
    entityType: "expense",
    entityId: expenseId,
    newData: { reason: trimmed },
  });

  return { id: id.toHexString(), status: "open" };
}

export async function resolveExpenseDispute(
  db: Db,
  actorId: ObjectId,
  disputeIdStr: string,
  resolutionNote: string
) {
  const disputeId = toObjectId(disputeIdStr, "disputeId");
  const { expenseDisputes } = getCollections(db);

  const dispute = await expenseDisputes.findOne({ _id: disputeId });
  if (!dispute) throw new AuthError("Dispute not found", 404);

  if (dispute.groupId) {
    await requireGroupMember(
      db,
      dispute.groupId.toHexString(),
      actorId.toHexString()
    );
  }

  const now = new Date();
  await expenseDisputes.updateOne(
    { _id: disputeId },
    {
      $set: {
        status: "resolved",
        resolutionNote: resolutionNote.trim(),
        resolvedBy: actorId,
        resolvedAt: now,
        updatedAt: now,
      },
    }
  );

  await recordAuditLog(db, {
    actorId,
    groupId: dispute.groupId,
    action: "EXPENSE_DISPUTE_RESOLVED",
    entityType: "expense",
    entityId: dispute.expenseId,
    newData: { resolutionNote: resolutionNote.trim() },
  });
}

export async function listGroupDisputes(
  db: Db,
  groupIdStr: string,
  userIdStr: string
) {
  const { group } = await requireGroupMember(db, groupIdStr, userIdStr);
  const { expenseDisputes, expenses, users } = getCollections(db);

  const docs = await expenseDisputes
    .find({ groupId: group._id })
    .sort({ createdAt: -1 })
    .toArray();

  const expIds = Array.from(new Set(docs.map((d) => d.expenseId.toHexString()))).map(
    (id) => new ObjectId(id)
  );
  const userIds = Array.from(new Set(docs.map((d) => d.raisedBy.toHexString()))).map(
    (id) => new ObjectId(id)
  );

  const [expDocs, userDocs] = await Promise.all([
    expIds.length > 0 ? expenses.find({ _id: { $in: expIds } }).toArray() : [],
    userIds.length > 0 ? users.find({ _id: { $in: userIds } }).toArray() : [],
  ]);

  const expMap = new Map(expDocs.map((e) => [e._id.toHexString(), e.title]));
  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  return docs.map((d) => ({
    id: d._id.toHexString(),
    expenseId: d.expenseId.toHexString(),
    expenseTitle: expMap.get(d.expenseId.toHexString()) ?? "Expense",
    raisedByName: userMap.get(d.raisedBy.toHexString()) ?? "Member",
    reason: d.reason,
    status: d.status,
    resolutionNote: d.resolutionNote,
    createdAt: d.createdAt.toISOString(),
  }));
}
