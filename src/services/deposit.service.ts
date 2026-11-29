import { ObjectId, type Db } from "mongodb";
import { getCollections, withTransaction } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import { recordAuditLog } from "./audit.service";

export async function createSecurityDeposit(
  actorId: ObjectId,
  input: {
    groupId: string;
    totalAmountRupees: number | string;
    paidDate: string;
    contributions: { userId: string; amountRupees: number | string }[];
  }
) {
  return withTransaction(async (session, db) => {
    const { group } = await requireGroupMember(
      db,
      input.groupId,
      actorId.toHexString()
    );

    const totalAmountPaise = rupeesToPaise(input.totalAmountRupees);
    if (totalAmountPaise <= 0) {
      throw new AuthError("Deposit amount must be greater than zero", 400);
    }

    const contributions = input.contributions.map((c) => ({
      userId: toObjectId(c.userId, "contributor"),
      amountPaise: rupeesToPaise(c.amountRupees),
      paidAt: new Date(input.paidDate),
    }));

    const sum = contributions.reduce((s, c) => s + c.amountPaise, 0);
    if (sum !== totalAmountPaise) {
      throw new AuthError(
        `Deposit contributions (${sum} paise) must equal total deposit (${totalAmountPaise} paise).`,
        400
      );
    }

    const { securityDeposits } = getCollections(db);
    const id = new ObjectId();
    const now = new Date();

    await securityDeposits.insertOne(
      {
        _id: id,
        groupId: group._id,
        totalAmountPaise,
        contributions,
        deductionsPaise: 0,
        refundAmountPaise: 0,
        refundDistributions: [],
        status: "held",
        paidDate: new Date(input.paidDate),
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
        action: "SECURITY_DEPOSIT_RECORDED",
        entityType: "securityDeposit",
        entityId: id,
        newData: { totalAmountPaise },
      },
      session
    );

    return { id: id.toHexString(), totalAmountPaise };
  });
}

export async function recordDepositRefund(
  actorId: ObjectId,
  depositIdStr: string,
  input: {
    deductionsRupees: number | string;
    deductionNotes?: string;
    refundDistributions: { userId: string; amountRupees: number | string }[];
  }
) {
  return withTransaction(async (session, db) => {
    const depositId = toObjectId(depositIdStr, "depositId");
    const { securityDeposits } = getCollections(db);

    const existing = await securityDeposits.findOne(
      { _id: depositId },
      { session }
    );
    if (!existing) throw new AuthError("Security deposit not found", 404);

    await requireGroupMember(
      db,
      existing.groupId.toHexString(),
      actorId.toHexString()
    );

    const deductionsPaise = rupeesToPaise(input.deductionsRupees);
    const now = new Date();
    const refundDistributions = input.refundDistributions.map((r) => ({
      userId: toObjectId(r.userId, "refundUserId"),
      amountPaise: rupeesToPaise(r.amountRupees),
      refundedAt: now,
    }));

    const refundAmountPaise = refundDistributions.reduce(
      (s, r) => s + r.amountPaise,
      0
    );

    if (refundAmountPaise + deductionsPaise > existing.totalAmountPaise) {
      throw new AuthError(
        "Refund + deductions cannot exceed the original security deposit.",
        400
      );
    }

    const status =
      refundAmountPaise + deductionsPaise === existing.totalAmountPaise
        ? ("refunded" as const)
        : ("partially_refunded" as const);

    await securityDeposits.updateOne(
      { _id: depositId },
      {
        $set: {
          deductionsPaise,
          deductionNotes: input.deductionNotes?.trim() || undefined,
          refundAmountPaise,
          refundDistributions,
          status,
          updatedAt: now,
        },
      },
      { session }
    );

    await recordAuditLog(
      db,
      {
        actorId,
        groupId: existing.groupId,
        action: "SECURITY_DEPOSIT_REFUNDED",
        entityType: "securityDeposit",
        entityId: depositId,
        newData: { deductionsPaise, refundAmountPaise, status },
      },
      session
    );

    return { status, refundAmountPaise, deductionsPaise };
  });
}

export async function listGroupDeposits(
  db: Db,
  groupIdStr: string,
  userIdStr: string
) {
  const { group } = await requireGroupMember(db, groupIdStr, userIdStr);
  const { securityDeposits, users } = getCollections(db);

  const docs = await securityDeposits
    .find({ groupId: group._id })
    .sort({ createdAt: -1 })
    .toArray();

  const userIds = new Set<string>();
  for (const d of docs) {
    d.contributions.forEach((c) => userIds.add(c.userId.toHexString()));
    d.refundDistributions.forEach((r) => userIds.add(r.userId.toHexString()));
  }

  const userDocs =
    userIds.size > 0
      ? await users
          .find({ _id: { $in: Array.from(userIds).map((id) => new ObjectId(id)) } })
          .toArray()
      : [];
  const nameMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  return docs.map((d) => ({
    id: d._id.toHexString(),
    totalAmountPaise: d.totalAmountPaise,
    deductionsPaise: d.deductionsPaise,
    deductionNotes: d.deductionNotes,
    refundAmountPaise: d.refundAmountPaise,
    status: d.status,
    paidDate: d.paidDate.toISOString(),
    createdBy: d.createdBy.toHexString(),
    contributions: d.contributions.map((c) => ({
      userId: c.userId.toHexString(),
      fullName: nameMap.get(c.userId.toHexString()) ?? "Roommate",
      amountPaise: c.amountPaise,
    })),
    refundDistributions: d.refundDistributions.map((r) => ({
      userId: r.userId.toHexString(),
      fullName: nameMap.get(r.userId.toHexString()) ?? "Roommate",
      amountPaise: r.amountPaise,
    })),
  }));
}

export async function deleteSecurityDeposit(
  actorId: ObjectId,
  depositIdStr: string
): Promise<void> {
  return withTransaction(async (session, db) => {
    const depositId = toObjectId(depositIdStr, "depositId");
    const { securityDeposits } = getCollections(db);
    const existing = await securityDeposits.findOne({ _id: depositId }, { session });
    if (!existing) throw new AuthError("Security deposit not found", 404);
    if (!existing.createdBy.equals(actorId)) {
      throw new AuthError("Only the creator can delete this security deposit", 403);
    }
    await securityDeposits.deleteOne({ _id: depositId }, { session });
  });
}
