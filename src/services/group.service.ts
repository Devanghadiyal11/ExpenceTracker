import { ObjectId, type Db } from "mongodb";
import { getCollections, withTransaction } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { requireGroupAdmin, requireGroupMember, toObjectId } from "@/lib/permissions/access";
import { rupeesToPaise } from "@/lib/utilities/money";
import { createNotificationsForUsers } from "./notification.service";
import { recordAuditLog } from "./audit.service";
import type { GroupModuleType, GroupType } from "@/types";

export async function createGroup(
  creatorId: ObjectId,
  input: {
    moduleType?: GroupModuleType;
    name: string;
    description?: string;
    groupType: GroupType;
    category?: string;
    location?: string;
    address?: string;
    monthlyStartDay?: number;
    defaultRentRupees?: number | string;
    currency: string;
    startDate?: string;
    endDate?: string;
    imageUrl?: string;
    memberIds?: string[];
    inviteFriendIds?: string[];
  }
) {
  return withTransaction(async (session, db) => {
    const { groups, groupMembers, users, recurringExpenses } = getCollections(db);
    const groupId = new ObjectId();
    const now = new Date();
    const moduleType: GroupModuleType = input.moduleType || "TEMPORARY";

    const defaultRentPaise =
      input.defaultRentRupees !== undefined && input.defaultRentRupees !== ""
        ? rupeesToPaise(input.defaultRentRupees)
        : undefined;

    const groupDoc = {
      _id: groupId,
      moduleType,
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      groupType: input.groupType,
      category: input.category?.trim() || undefined,
      location: input.location?.trim() || undefined,
      address: input.address?.trim() || undefined,
      monthlyStartDay: input.monthlyStartDay,
      defaultRentPaise,
      currency: input.currency.toUpperCase(),
      createdBy: creatorId,
      startDate: input.startDate ? new Date(input.startDate) : undefined,
      endDate: input.endDate ? new Date(input.endDate) : undefined,
      imageUrl: input.imageUrl || undefined,
      status: "active" as const,
      createdAt: now,
      updatedAt: now,
    };

    await groups.insertOne(groupDoc, { session });

    // Resolve invited users by ObjectId and/or 6-digit Friend ID
    const invitedObjectIds = new Set<string>();
    for (const id of input.memberIds || []) {
      if (ObjectId.isValid(id) && id !== creatorId.toHexString()) {
        invitedObjectIds.add(id);
      }
    }

    const cleanedFriendIds = (input.inviteFriendIds || [])
      .map((f) => f.trim())
      .filter((f) => /^\d{6}$/.test(f));

    if (cleanedFriendIds.length > 0) {
      const matchedByFriendId = await users
        .find({ friendId: { $in: cleanedFriendIds }, isActive: true }, { session })
        .toArray();
      for (const u of matchedByFriendId) {
        if (!u._id.equals(creatorId)) {
          invitedObjectIds.add(u._id.toHexString());
        }
      }
    }

    const validInvitedUsers =
      invitedObjectIds.size > 0
        ? await users
            .find(
              {
                _id: {
                  $in: Array.from(invitedObjectIds).map((id) => new ObjectId(id)),
                },
                isActive: true,
              },
              { session }
            )
            .toArray()
        : [];

    const creatorMemberDoc = {
      _id: new ObjectId(),
      groupId,
      userId: creatorId,
      role: "admin" as const,
      joinedAt: now,
      status: "active" as const,
    };

    const invitedMemberDocs = validInvitedUsers.map((u) => ({
      _id: new ObjectId(),
      groupId,
      userId: u._id,
      role: "member" as const,
      joinedAt: now,
      status: "invited" as const,
    }));

    await groupMembers.insertMany([creatorMemberDoc, ...invitedMemberDocs], {
      session,
    });

    // Auto-create Monthly Room Rent recurring template when defaultRentPaise is provided
    if (moduleType === "MONTHLY" && defaultRentPaise && defaultRentPaise > 0) {
      const startDay = input.monthlyStartDay || 1;
      const startDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), startDay)
      );
      await recurringExpenses.insertOne(
        {
          _id: new ObjectId(),
          groupId,
          title: "Room Rent",
          description: "Auto-created monthly room rent (splits equally among active roommates)",
          category: "Room Rent",
          amountPaise: defaultRentPaise,
          currency: groupDoc.currency,
          frequency: "monthly",
          paidBy: [{ userId: creatorId, amountPaise: defaultRentPaise }],
          participants: [{ userId: creatorId, sharePaise: defaultRentPaise }],
          splitType: "equal",
          startDate,
          nextDueDate: startDate,
          dueDayOfMonth: startDay,
          reminderDaysBefore: 3,
          requireReview: false,
          isActive: true,
          isCancelled: false,
          createdBy: creatorId,
          createdAt: now,
          updatedAt: now,
        },
        { session }
      );
    }

    if (validInvitedUsers.length > 0) {
      await createNotificationsForUsers(
        db,
        validInvitedUsers.map((u) => u._id),
        creatorId,
        {
          type: "group_invite",
          title:
            moduleType === "MONTHLY"
              ? "Household Invitation"
              : "Plan Invitation",
          message: `You were invited to join "${groupDoc.name}". Accept or reject in your dashboard.`,
          relatedEntityId: groupId,
        },
        session
      );
    }

    await recordAuditLog(
      db,
      {
        actorId: creatorId,
        groupId,
        action:
          moduleType === "MONTHLY" ? "HOUSEHOLD_CREATED" : "PLAN_CREATED",
        entityType: "group",
        entityId: groupId,
        newData: {
          name: groupDoc.name,
          moduleType,
          invitedCount: invitedMemberDocs.length,
        },
      },
      session
    );

    return {
      id: groupId.toHexString(),
      moduleType: groupDoc.moduleType,
      name: groupDoc.name,
      groupType: groupDoc.groupType,
      currency: groupDoc.currency,
      status: groupDoc.status,
    };
  });
}

export async function listUserGroups(
  db: Db,
  userId: ObjectId,
  moduleType?: GroupModuleType
) {
  const { groupMembers, groups, expenses } = getCollections(db);

  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const groupIds = memberships.map((m) => m.groupId);

  if (groupIds.length === 0) return [];

  const groupFilter: Record<string, unknown> = { _id: { $in: groupIds } };
  if (moduleType) {
    groupFilter.moduleType = moduleType;
  }

  const groupDocs = await groups
    .find(groupFilter)
    .sort({ updatedAt: -1 })
    .toArray();

  const roleMap = new Map(memberships.map((m) => [m.groupId.toHexString(), m.role]));
  const filteredGroupIds = groupDocs.map((g) => g._id);

  if (filteredGroupIds.length === 0) return [];

  const memberCounts = await groupMembers
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { groupId: { $in: filteredGroupIds }, status: "active" } },
      { $group: { _id: "$groupId", count: { $sum: 1 } } },
    ])
    .toArray();
  const countMap = new Map(memberCounts.map((c) => [c._id.toHexString(), c.count]));

  const expenseTotals = await expenses
    .aggregate<{ _id: ObjectId; totalPaise: number; expenseCount: number }>([
      { $match: { groupId: { $in: filteredGroupIds }, status: "active" } },
      {
        $group: {
          _id: "$groupId",
          totalPaise: { $sum: "$totalAmountPaise" },
          expenseCount: { $sum: 1 },
        },
      },
    ])
    .toArray();
  const expMap = new Map(expenseTotals.map((e) => [e._id.toHexString(), e]));

  return groupDocs.map((g) => {
    const idStr = g._id.toHexString();
    const exp = expMap.get(idStr);
    return {
      id: idStr,
      moduleType: g.moduleType || "TEMPORARY",
      name: g.name,
      description: g.description,
      groupType: g.groupType,
      category: g.category,
      location: g.location,
      address: g.address,
      monthlyStartDay: g.monthlyStartDay,
      defaultRentPaise: g.defaultRentPaise,
      currency: g.currency,
      status: g.status,
      myRole: roleMap.get(idStr) ?? "member",
      memberCount: countMap.get(idStr) ?? 1,
      totalExpensePaise: exp?.totalPaise ?? 0,
      expenseCount: exp?.expenseCount ?? 0,
      startDate: g.startDate?.toISOString(),
      endDate: g.endDate?.toISOString(),
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    };
  });
}

export async function listPendingGroupInvitations(db: Db, userId: ObjectId) {
  const { groupMembers, groups, users } = getCollections(db);
  const invited = await groupMembers
    .find({ userId, status: "invited" })
    .sort({ joinedAt: -1 })
    .toArray();

  if (invited.length === 0) return [];

  const groupIds = invited.map((i) => i.groupId);
  const groupDocs = await groups.find({ _id: { $in: groupIds } }).toArray();
  const creatorIds = groupDocs.map((g) => g.createdBy);
  const creatorDocs = await users
    .find({ _id: { $in: creatorIds } })
    .toArray();
  const creatorMap = new Map(
    creatorDocs.map((u) => [u._id.toHexString(), u.fullName])
  );

  return groupDocs.map((g) => ({
    groupId: g._id.toHexString(),
    moduleType: g.moduleType || "TEMPORARY",
    name: g.name,
    groupType: g.groupType,
    location: g.location || g.address,
    invitedByName: creatorMap.get(g.createdBy.toHexString()) ?? "Admin",
    createdAt: g.createdAt.toISOString(),
  }));
}

export async function respondToGroupInvitation(
  db: Db,
  groupIdStr: string,
  userId: ObjectId,
  action: "accept" | "reject"
) {
  const groupId = toObjectId(groupIdStr, "groupId");
  const { groupMembers, groups, users } = getCollections(db);

  const invite = await groupMembers.findOne({
    groupId,
    userId,
    status: "invited",
  });
  if (!invite) {
    throw new AuthError("Pending group invitation not found", 404);
  }

  const group = await groups.findOne({ _id: groupId });
  if (!group) throw new AuthError("Group not found", 404);

  const actor = await users.findOne({ _id: userId });

  if (action === "accept") {
    const now = new Date();
    await groupMembers.updateOne(
      { _id: invite._id },
      { $set: { status: "active", joinedAt: now } }
    );

    await createNotificationsForUsers(db, [group.createdBy], userId, {
      type: "group_invite_accepted",
      title: "Invitation Accepted",
      message: `${actor?.fullName || "A friend"} joined "${group.name}".`,
      relatedEntityId: groupId,
    });

    await recordAuditLog(db, {
      actorId: userId,
      groupId,
      action: "MEMBER_JOINED",
      entityType: "group",
      entityId: groupId,
      newData: { userId: userId.toHexString(), fullName: actor?.fullName },
    });

    return { groupId: groupIdStr, status: "active" };
  }

  await groupMembers.deleteOne({ _id: invite._id });
  return { groupId: groupIdStr, status: "rejected" };
}

export async function getGroupDetails(
  db: Db,
  groupIdStr: string,
  userIdStr: string
) {
  const { group, membership } = await requireGroupMember(db, groupIdStr, userIdStr);
  const { groupMembers, users } = getCollections(db);

  const memberDocs = await groupMembers.find({ groupId: group._id }).toArray();
  const userDocs = await users
    .find({ _id: { $in: memberDocs.map((m) => m.userId) } })
    .toArray();
  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));

  const members = memberDocs.map((m) => {
    const u = userMap.get(m.userId.toHexString());
    return {
      userId: m.userId.toHexString(),
      friendId: u?.friendId ?? "",
      fullName: u?.fullName ?? "Unknown User",
      mobileNumber: u?.normalizedMobile ?? "",
      profileImage: u?.profileImage,
      role: m.role,
      status: m.status,
      joinedAt: m.joinedAt.toISOString(),
    };
  });

  return {
    id: group._id.toHexString(),
    moduleType: group.moduleType || "TEMPORARY",
    name: group.name,
    description: group.description,
    groupType: group.groupType,
    category: group.category,
    location: group.location,
    address: group.address,
    monthlyStartDay: group.monthlyStartDay,
    defaultRentPaise: group.defaultRentPaise,
    currency: group.currency,
    status: group.status,
    createdBy: group.createdBy.toHexString(),
    myRole: membership.role,
    startDate: group.startDate?.toISOString(),
    endDate: group.endDate?.toISOString(),
    createdAt: group.createdAt.toISOString(),
    members,
  };
}

export async function addGroupMember(
  db: Db,
  groupIdStr: string,
  actorIdStr: string,
  target: { userId?: string; friendId?: string }
) {
  const { group } = await requireGroupAdmin(db, groupIdStr, actorIdStr);
  const actorId = toObjectId(actorIdStr, "actorId");
  const { users, groupMembers } = getCollections(db);

  let targetUser = null;
  if (target.userId && ObjectId.isValid(target.userId)) {
    targetUser = await users.findOne({
      _id: new ObjectId(target.userId),
      isActive: true,
    });
  } else if (target.friendId) {
    const cleaned = target.friendId.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      throw new AuthError("Friend ID must be a 6-digit number", 400);
    }
    targetUser = await users.findOne({ friendId: cleaned, isActive: true });
  }

  if (!targetUser) throw new AuthError("User not found", 404);

  const existing = await groupMembers.findOne({
    groupId: group._id,
    userId: targetUser._id,
  });

  const now = new Date();
  if (existing) {
    if (existing.status === "active") {
      throw new AuthError("User is already an active member of this group", 409);
    }
    if (existing.status === "invited") {
      throw new AuthError("User already has a pending invitation", 409);
    }
    await groupMembers.updateOne(
      { _id: existing._id },
      { $set: { status: "invited", joinedAt: now, role: "member" } }
    );
  } else {
    await groupMembers.insertOne({
      _id: new ObjectId(),
      groupId: group._id,
      userId: targetUser._id,
      role: "member",
      joinedAt: now,
      status: "invited",
    });
  }

  await createNotificationsForUsers(db, [targetUser._id], actorId, {
    type: "group_invite",
    title:
      group.moduleType === "MONTHLY"
        ? "Household Invitation"
        : "Plan Invitation",
    message: `You were invited to "${group.name}".`,
    relatedEntityId: group._id,
  });

  await recordAuditLog(db, {
    actorId,
    groupId: group._id,
    action: "MEMBER_INVITED",
    entityType: "group",
    entityId: group._id,
    newData: {
      invitedUserId: targetUser._id.toHexString(),
      fullName: targetUser.fullName,
    },
  });
}

export async function removeGroupMember(
  db: Db,
  groupIdStr: string,
  actorIdStr: string,
  targetUserIdStr: string
) {
  const { group } = await requireGroupAdmin(db, groupIdStr, actorIdStr);
  const targetUserId = toObjectId(targetUserIdStr, "targetUserId");
  const actorId = toObjectId(actorIdStr, "actorId");

  if (targetUserId.equals(actorId)) {
    throw new AuthError(
      "Group admin cannot remove themselves without transferring ownership",
      400
    );
  }

  const { groupMembers, users } = getCollections(db);
  const res = await groupMembers.updateOne(
    { groupId: group._id, userId: targetUserId, status: "active" },
    { $set: { status: "removed" } }
  );

  if (res.matchedCount === 0) {
    throw new AuthError("Active member not found in group", 404);
  }

  const targetUser = await users.findOne({ _id: targetUserId });

  await createNotificationsForUsers(db, [targetUserId], actorId, {
    type: "member_changed",
    title: "Removed from Group",
    message: `You were removed from "${group.name}". Historical transactions remain preserved.`,
    relatedEntityId: group._id,
  });

  await recordAuditLog(db, {
    actorId,
    groupId: group._id,
    action: "MEMBER_REMOVED",
    entityType: "group",
    entityId: group._id,
    newData: {
      removedUserId: targetUserId.toHexString(),
      fullName: targetUser?.fullName,
    },
  });
}

export async function leaveGroup(
  db: Db,
  groupIdStr: string,
  userIdStr: string
) {
  const { group, membership } = await requireGroupMember(db, groupIdStr, userIdStr);
  const userId = toObjectId(userIdStr, "userId");
  const { groupMembers } = getCollections(db);

  if (membership.role === "admin") {
    const otherAdmins = await groupMembers.countDocuments({
      groupId: group._id,
      role: "admin",
      status: "active",
      userId: { $ne: userId },
    });
    if (otherAdmins === 0) {
      throw new AuthError(
        "Transfer group ownership to another member before leaving.",
        400
      );
    }
  }

  await groupMembers.updateOne(
    { _id: membership._id },
    { $set: { status: "removed" } }
  );

  await recordAuditLog(db, {
    actorId: userId,
    groupId: group._id,
    action: "MEMBER_LEFT",
    entityType: "group",
    entityId: group._id,
    newData: { userId: userIdStr },
  });
}

export async function transferGroupOwnership(
  db: Db,
  groupIdStr: string,
  actorIdStr: string,
  newAdminUserIdStr: string
) {
  const { group } = await requireGroupAdmin(db, groupIdStr, actorIdStr);
  const newAdminId = toObjectId(newAdminUserIdStr, "newAdminUserId");
  const actorId = toObjectId(actorIdStr, "actorId");
  const { groupMembers } = getCollections(db);

  const targetMember = await groupMembers.findOne({
    groupId: group._id,
    userId: newAdminId,
    status: "active",
  });
  if (!targetMember) {
    throw new AuthError("Target user must be an active member of the group", 400);
  }

  await groupMembers.updateOne(
    { groupId: group._id, userId: newAdminId },
    { $set: { role: "admin" } }
  );
  await groupMembers.updateOne(
    { groupId: group._id, userId: actorId },
    { $set: { role: "member" } }
  );
}

export async function deleteGroup(
  actorId: ObjectId,
  groupIdStr: string
): Promise<void> {
  const groupId = toObjectId(groupIdStr, "groupId");
  return withTransaction(async (session, db) => {
    const {
      groups,
      groupMembers,
      expenses,
      settlements,
      recurringExpenses,
      recurringExpenseOccurrences,
      securityDeposits,
      expenseComments,
      expenseDisputes,
    } = getCollections(db);

    const group = await groups.findOne({ _id: groupId }, { session });
    if (!group) throw new AuthError("Group not found", 404);
    if (!group.createdBy.equals(actorId)) {
      throw new AuthError("Only the creator can delete this group", 403);
    }

    await Promise.all([
      groupMembers.deleteMany({ groupId }, { session }),
      expenses.deleteMany({ groupId }, { session }),
      settlements.deleteMany({ groupId }, { session }),
      recurringExpenses.deleteMany({ groupId }, { session }),
      recurringExpenseOccurrences.deleteMany({ groupId }, { session }),
      securityDeposits.deleteMany({ groupId }, { session }),
      expenseComments.deleteMany({ groupId }, { session }),
      expenseDisputes.deleteMany({ groupId }, { session }),
      groups.deleteOne({ _id: groupId }, { session }),
    ]);
  });
}
