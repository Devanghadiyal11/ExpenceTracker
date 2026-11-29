import { ObjectId, type Db } from "mongodb";
import { getCollections, withTransaction } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import { createNotificationsForUsers } from "./notification.service";
import { recordAuditLog } from "./audit.service";
import type { PaymentMethod } from "@/types";

export async function recordSettlement(
  actorId: ObjectId,
  input: {
    groupId?: string | null;
    fromUserId: string;
    toUserId: string;
    amountRupees: number | string;
    paymentMethod: PaymentMethod;
    status?: "pending" | "completed";
    paidAt?: string;
    referenceNumber?: string;
    notes?: string;
  }
) {
  return withTransaction(async (session, db) => {
    const fromUserId = toObjectId(input.fromUserId, "fromUserId");
    const toUserId = toObjectId(input.toUserId, "toUserId");

    if (fromUserId.equals(toUserId)) {
      throw new AuthError("Payer and receiver cannot be the same user", 400);
    }

    const amountPaise = rupeesToPaise(input.amountRupees);
    if (amountPaise <= 0) {
      throw new AuthError("Settlement amount must be greater than zero", 400);
    }

    let groupObjectId: ObjectId | undefined;
    if (input.groupId) {
      const { group } = await requireGroupMember(
        db,
        input.groupId,
        actorId.toHexString()
      );
      groupObjectId = group._id;
    } else if (!actorId.equals(fromUserId) && !actorId.equals(toUserId)) {
      throw new AuthError("You can only record direct settlements you are part of", 403);
    }

    const { settlements, users } = getCollections(db);
    const now = new Date();
    const paidAt = input.paidAt ? new Date(input.paidAt) : now;
    const status = input.status ?? "completed";

    // Duplicate settlement guard: prevent identical settlement within 10 seconds
    const recentCutoff = new Date(Date.now() - 10_000);
    const duplicate = await settlements.findOne(
      {
        ...(groupObjectId ? { groupId: groupObjectId } : { groupId: { $exists: false } }),
        fromUserId,
        toUserId,
        amountPaise,
        status,
        createdAt: { $gte: recentCutoff },
      },
      { session }
    );
    if (duplicate) {
      throw new AuthError(
        "Duplicate settlement detected. Please wait a moment before recording the same payment again.",
        409
      );
    }

    const settlementId = new ObjectId();
    const doc = {
      _id: settlementId,
      ...(groupObjectId ? { groupId: groupObjectId } : {}),
      fromUserId,
      toUserId,
      amountPaise,
      paymentMethod: input.paymentMethod,
      status,
      paidAt,
      referenceNumber: input.referenceNumber?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
    };

    await settlements.insertOne(doc, { session });

    const fromUser = await users.findOne({ _id: fromUserId }, { session });
    const toUser = await users.findOne({ _id: toUserId }, { session });

    await createNotificationsForUsers(
      db,
      [fromUserId, toUserId],
      actorId,
      {
        type: "settlement_recorded",
        title: status === "completed" ? "Payment Recorded" : "Pending Settlement",
        message: `${fromUser?.fullName || "Member"} → ${
          toUser?.fullName || "Member"
        }: ₹${(amountPaise / 100).toFixed(2)} (${input.paymentMethod.toUpperCase()})`,
        relatedEntityId: settlementId,
      },
      session
    );

    await recordAuditLog(
      db,
      {
        actorId,
        action: "SETTLEMENT_RECORDED",
        entityType: "settlement",
        entityId: settlementId,
        newData: {
          fromUserId: fromUserId.toHexString(),
          toUserId: toUserId.toHexString(),
          amountPaise,
          status,
          paymentMethod: input.paymentMethod,
        },
      },
      session
    );

    return { id: settlementId.toHexString(), amountPaise, status };
  });
}

export async function updateSettlementStatus(
  actorId: ObjectId,
  settlementIdStr: string,
  newStatus: "completed" | "cancelled"
) {
  return withTransaction(async (session, db) => {
    const settlementId = toObjectId(settlementIdStr, "settlementId");
    const { settlements, groupMembers } = getCollections(db);

    const existing = await settlements.findOne({ _id: settlementId }, { session });
    if (!existing) throw new AuthError("Settlement not found", 404);

    let isAuthorized =
      existing.createdBy.equals(actorId) ||
      existing.fromUserId.equals(actorId) ||
      existing.toUserId.equals(actorId);

    if (existing.groupId && !isAuthorized) {
      const m = await groupMembers.findOne(
        { groupId: existing.groupId, userId: actorId, status: "active" },
        { session }
      );
      if (m?.role === "admin") isAuthorized = true;
    }

    if (!isAuthorized) {
      throw new AuthError("You do not have permission to update this settlement", 403);
    }

    if (existing.status === newStatus) {
      return { id: settlementId.toHexString(), status: newStatus };
    }

    await settlements.updateOne(
      { _id: settlementId },
      { $set: { status: newStatus, updatedAt: new Date() } },
      { session }
    );

    await recordAuditLog(
      db,
      {
        actorId,
        action: `SETTLEMENT_${newStatus.toUpperCase()}`,
        entityType: "settlement",
        entityId: settlementId,
        previousData: { status: existing.status },
        newData: { status: newStatus },
      },
      session
    );

    return { id: settlementId.toHexString(), status: newStatus };
  });
}

export async function listSettlements(
  db: Db,
  userId: ObjectId,
  groupIdStr?: string
) {
  const { settlements, groupMembers, groups, users } = getCollections(db);

  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const userGroupIds = memberships.map((m) => m.groupId);

  const query: Record<string, unknown> = {};
  if (groupIdStr) {
    const gId = toObjectId(groupIdStr, "groupId");
    if (!userGroupIds.some((id) => id.equals(gId))) {
      throw new AuthError("You do not have access to this group", 403);
    }
    query.groupId = gId;
  } else {
    query.$or = [
      { groupId: { $in: userGroupIds } },
      { fromUserId: userId },
      { toUserId: userId },
    ];
  }

  const docs = await settlements
    .find(query)
    .sort({ paidAt: -1, createdAt: -1 })
    .limit(100)
    .toArray();

  const userIds = new Set<string>();
  const groupIds = new Set<string>();
  for (const s of docs) {
    userIds.add(s.fromUserId.toHexString());
    userIds.add(s.toUserId.toHexString());
    if (s.groupId) groupIds.add(s.groupId.toHexString());
  }

  const [userDocs, groupDocs] = await Promise.all([
    users
      .find({ _id: { $in: Array.from(userIds).map((id) => new ObjectId(id)) } })
      .toArray(),
    groupIds.size > 0
      ? groups
          .find({ _id: { $in: Array.from(groupIds).map((id) => new ObjectId(id)) } })
          .toArray()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));
  const groupMap = new Map(groupDocs.map((g) => [g._id.toHexString(), g.name]));

  return docs.map((s) => ({
    id: s._id.toHexString(),
    groupId: s.groupId?.toHexString(),
    groupName: s.groupId ? groupMap.get(s.groupId.toHexString()) : undefined,
    fromUserId: s.fromUserId.toHexString(),
    fromUserName: userMap.get(s.fromUserId.toHexString()) ?? "Unknown",
    toUserId: s.toUserId.toHexString(),
    toUserName: userMap.get(s.toUserId.toHexString()) ?? "Unknown",
    amountPaise: s.amountPaise,
    paymentMethod: s.paymentMethod,
    status: s.status,
    paidAt: s.paidAt.toISOString(),
    referenceNumber: s.referenceNumber,
    notes: s.notes,
    createdBy: s.createdBy.toHexString(),
    createdAt: s.createdAt.toISOString(),
  }));
}

export async function deleteSettlement(
  actorId: ObjectId,
  settlementIdStr: string
): Promise<void> {
  return withTransaction(async (session, db) => {
    const settlementId = toObjectId(settlementIdStr, "settlementId");
    const { settlements } = getCollections(db);

    const existing = await settlements.findOne({ _id: settlementId }, { session });
    if (!existing) throw new AuthError("Settlement not found", 404);
    if (!existing.createdBy.equals(actorId)) {
      throw new AuthError("Only the creator of this settlement can delete it", 403);
    }

    await settlements.deleteOne({ _id: settlementId }, { session });

    await recordAuditLog(
      db,
      {
        actorId,
        ...(existing.groupId ? { groupId: existing.groupId } : {}),
        action: "SETTLEMENT_DELETED",
        entityType: "settlement",
        entityId: settlementId,
        previousData: {
          amountPaise: existing.amountPaise,
          status: existing.status,
        },
      },
      session
    );
  });
}
