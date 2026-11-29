import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { requireGroupMember, toObjectId } from "@/lib/permissions/access";
import {
  calculateMemberBalances,
  generateSettlementInstructions,
} from "@/lib/calculations/settlement";

export async function getGroupBalancesAndInstructions(
  db: Db,
  groupIdStr: string,
  userIdStr: string
) {
  const { group } = await requireGroupMember(db, groupIdStr, userIdStr);
  const { expenses, settlements, groupMembers, users } = getCollections(db);

  const [expDocs, settDocs, memberDocs] = await Promise.all([
    expenses.find({ groupId: group._id, status: "active" }).toArray(),
    settlements.find({ groupId: group._id, status: "completed" }).toArray(),
    groupMembers.find({ groupId: group._id }).toArray(),
  ]);

  const userIds = new Set<string>(memberDocs.map((m) => m.userId.toHexString()));
  for (const e of expDocs) {
    e.paidBy.forEach((p) => userIds.add(p.userId.toHexString()));
    e.participants.forEach((p) => userIds.add(p.userId.toHexString()));
  }
  for (const s of settDocs) {
    userIds.add(s.fromUserId.toHexString());
    userIds.add(s.toUserId.toHexString());
  }

  const userDocs = await users
    .find({ _id: { $in: Array.from(userIds).map((id) => new ObjectId(id)) } })
    .toArray();
  const nameMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  const balances = calculateMemberBalances(
    expDocs.map((e) => ({
      paidBy: e.paidBy.map((p) => ({
        userId: p.userId.toHexString(),
        amountPaise: p.amountPaise,
      })),
      participants: e.participants.map((p) => ({
        userId: p.userId.toHexString(),
        sharePaise: p.sharePaise,
      })),
      status: e.status,
    })),
    settDocs.map((s) => ({
      fromUserId: s.fromUserId.toHexString(),
      toUserId: s.toUserId.toHexString(),
      amountPaise: s.amountPaise,
      status: s.status,
    })),
    nameMap,
    memberDocs.filter((m) => m.status === "active").map((m) => m.userId.toHexString())
  );

  const instructions = generateSettlementInstructions(balances, nameMap);
  const totalGroupExpensePaise = expDocs.reduce((s, e) => s + e.totalAmountPaise, 0);

  return {
    groupId: group._id.toHexString(),
    groupName: group.name,
    currency: group.currency,
    totalGroupExpensePaise,
    balances,
    instructions,
  };
}

export async function getDirectFriendBalance(
  db: Db,
  currentUserId: ObjectId,
  friendIdStr: string
) {
  const friendId = toObjectId(friendIdStr, "friendId");
  const { expenses, settlements, users } = getCollections(db);

  const [expDocs, settDocs, userDocs] = await Promise.all([
    expenses
      .find({
        groupId: { $exists: false },
        status: "active",
        $and: [
          { $or: [{ "paidBy.userId": currentUserId }, { "participants.userId": currentUserId }] },
          { $or: [{ "paidBy.userId": friendId }, { "participants.userId": friendId }] },
        ],
      })
      .toArray(),
    settlements
      .find({
        groupId: { $exists: false },
        status: "completed",
        $or: [
          { fromUserId: currentUserId, toUserId: friendId },
          { fromUserId: friendId, toUserId: currentUserId },
        ],
      })
      .toArray(),
    users.find({ _id: { $in: [currentUserId, friendId] } }).toArray(),
  ]);

  const nameMap = new Map(userDocs.map((u) => [u._id.toHexString(), u.fullName]));

  const balances = calculateMemberBalances(
    expDocs.map((e) => ({
      paidBy: e.paidBy.map((p) => ({
        userId: p.userId.toHexString(),
        amountPaise: p.amountPaise,
      })),
      participants: e.participants.map((p) => ({
        userId: p.userId.toHexString(),
        sharePaise: p.sharePaise,
      })),
      status: e.status,
    })),
    settDocs.map((s) => ({
      fromUserId: s.fromUserId.toHexString(),
      toUserId: s.toUserId.toHexString(),
      amountPaise: s.amountPaise,
      status: s.status,
    })),
    nameMap,
    [currentUserId.toHexString(), friendId.toHexString()]
  );

  const instructions = generateSettlementInstructions(balances, nameMap);
  const myBalance =
    balances.find((b) => b.userId === currentUserId.toHexString())?.netBalancePaise ?? 0;

  return {
    friendId: friendId.toHexString(),
    friendName: nameMap.get(friendId.toHexString()) ?? "Friend",
    myNetBalancePaise: myBalance,
    balances,
    instructions,
  };
}

export async function getUserFinancialOverview(db: Db, userId: ObjectId) {
  const { groupMembers, groups, expenses, settlements, friendships, users } =
    getCollections(db);

  const userIdStr = userId.toHexString();
  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const groupIds = memberships.map((m) => m.groupId);

  const groupDocs =
    groupIds.length > 0
      ? await groups.find({ _id: { $in: groupIds } }).toArray()
      : [];

  // Batch-fetch all group expenses, settlements, members, and users in parallel (eliminates N+1 queries)
  const [allGroupExps, allGroupSetts, allGroupMembers] =
    groupIds.length > 0
      ? await Promise.all([
          expenses
            .find({ groupId: { $in: groupIds }, status: "active" })
            .toArray(),
          settlements
            .find({ groupId: { $in: groupIds }, status: "completed" })
            .toArray(),
          groupMembers.find({ groupId: { $in: groupIds } }).toArray(),
        ])
      : [[], [], []];

  const allUserIdsSet = new Set<string>([userIdStr]);
  for (const m of allGroupMembers) allUserIdsSet.add(m.userId.toHexString());
  for (const e of allGroupExps) {
    e.paidBy.forEach((p) => allUserIdsSet.add(p.userId.toHexString()));
    e.participants.forEach((p) => allUserIdsSet.add(p.userId.toHexString()));
  }
  for (const s of allGroupSetts) {
    allUserIdsSet.add(s.fromUserId.toHexString());
    allUserIdsSet.add(s.toUserId.toHexString());
  }

  const allUserDocs = await users
    .find(
      { _id: { $in: Array.from(allUserIdsSet).map((id) => new ObjectId(id)) } },
      { projection: { fullName: 1 } }
    )
    .toArray();
  const allNameMap = new Map(
    allUserDocs.map((u) => [u._id.toHexString(), u.fullName])
  );

  let totalExpensesPaise = 0;
  let totalPaidPaise = 0;
  let totalSharePaise = 0;
  let totalOwedToYouPaise = 0;
  let totalYouOwePaise = 0;

  const groupSummaries: {
    groupId: string;
    groupName: string;
    groupType: string;
    status: string;
    totalExpensePaise: number;
    myNetBalancePaise: number;
    instructions: ReturnType<typeof generateSettlementInstructions>;
  }[] = [];

  for (const g of groupDocs) {
    const gIdStr = g._id.toHexString();
    const gExps = allGroupExps.filter((e) => e.groupId?.equals(g._id));
    const gSetts = allGroupSetts.filter((s) => s.groupId?.equals(g._id));
    const gMembers = allGroupMembers.filter(
      (m) => m.groupId.equals(g._id) && m.status === "active"
    );

    const balances = calculateMemberBalances(
      gExps.map((e) => ({
        paidBy: e.paidBy.map((p) => ({
          userId: p.userId.toHexString(),
          amountPaise: p.amountPaise,
        })),
        participants: e.participants.map((p) => ({
          userId: p.userId.toHexString(),
          sharePaise: p.sharePaise,
        })),
        status: e.status,
      })),
      gSetts.map((s) => ({
        fromUserId: s.fromUserId.toHexString(),
        toUserId: s.toUserId.toHexString(),
        amountPaise: s.amountPaise,
        status: s.status,
      })),
      allNameMap,
      gMembers.map((m) => m.userId.toHexString())
    );

    const instructions = generateSettlementInstructions(balances, allNameMap);
    const totalGroupExpensePaise = gExps.reduce(
      (s, e) => s + e.totalAmountPaise,
      0
    );
    const myBal = balances.find((b) => b.userId === userIdStr);
    const net = myBal?.netBalancePaise ?? 0;

    totalExpensesPaise += totalGroupExpensePaise;
    totalPaidPaise += myBal?.totalPaidPaise ?? 0;
    totalSharePaise += myBal?.totalSharePaise ?? 0;

    if (net > 0) totalOwedToYouPaise += net;
    else if (net < 0) totalYouOwePaise += -net;

    groupSummaries.push({
      groupId: gIdStr,
      groupName: g.name,
      groupType: g.groupType,
      status: g.status,
      totalExpensePaise: totalGroupExpensePaise,
      myNetBalancePaise: net,
      instructions,
    });
  }

  // Direct friend balances (non-group)
  const friendDocs = await friendships
    .find({
      status: "accepted",
      $or: [{ requesterId: userId }, { receiverId: userId }],
    })
    .toArray();

  const friendIds = friendDocs.map((f) =>
    f.requesterId.equals(userId) ? f.receiverId : f.requesterId
  );
  const friendUsers =
    friendIds.length > 0
      ? await users.find({ _id: { $in: friendIds } }).toArray()
      : [];
  const friendNameMap = new Map(
    friendUsers.map((u) => [u._id.toHexString(), u.fullName])
  );

  const directExpDocs = await expenses
    .find({
      groupId: { $exists: false },
      status: "active",
      $or: [{ "paidBy.userId": userId }, { "participants.userId": userId }],
    })
    .toArray();

  const directSettDocs = await settlements
    .find({
      groupId: { $exists: false },
      status: "completed",
      $or: [{ fromUserId: userId }, { toUserId: userId }],
    })
    .toArray();

  for (const e of directExpDocs) {
    totalExpensesPaise += e.totalAmountPaise;
    const myPaid = e.paidBy.find((p) => p.userId.equals(userId))?.amountPaise ?? 0;
    const myShare =
      e.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0;
    totalPaidPaise += myPaid;
    totalSharePaise += myShare;
  }

  const directFriendBalances: {
    friendId: string;
    friendName: string;
    netBalancePaise: number;
  }[] = [];

  for (const fId of friendIds) {
    const fIdStr = fId.toHexString();
    const fExps = directExpDocs.filter(
      (e) =>
        e.paidBy.some((p) => p.userId.equals(fId)) ||
        e.participants.some((p) => p.userId.equals(fId))
    );
    const fSetts = directSettDocs.filter(
      (s) => s.fromUserId.equals(fId) || s.toUserId.equals(fId)
    );
    const bals = calculateMemberBalances(
      fExps.map((e) => ({
        paidBy: e.paidBy.map((p) => ({
          userId: p.userId.toHexString(),
          amountPaise: p.amountPaise,
        })),
        participants: e.participants.map((p) => ({
          userId: p.userId.toHexString(),
          sharePaise: p.sharePaise,
        })),
        status: e.status,
      })),
      fSetts.map((s) => ({
        fromUserId: s.fromUserId.toHexString(),
        toUserId: s.toUserId.toHexString(),
        amountPaise: s.amountPaise,
        status: s.status,
      })),
      undefined,
      [userIdStr, fIdStr]
    );
    const myDirectNet =
      bals.find((b) => b.userId === userIdStr)?.netBalancePaise ?? 0;
    if (myDirectNet > 0) totalOwedToYouPaise += myDirectNet;
    else if (myDirectNet < 0) totalYouOwePaise += -myDirectNet;

    directFriendBalances.push({
      friendId: fIdStr,
      friendName: friendNameMap.get(fIdStr) ?? "Friend",
      netBalancePaise: myDirectNet,
    });
  }

  const netBalancePaise = totalOwedToYouPaise - totalYouOwePaise;

  return {
    totalExpensesPaise,
    totalPaidPaise,
    totalSharePaise,
    totalOwedToYouPaise,
    totalYouOwePaise,
    netBalancePaise,
    totalGroups: groupDocs.length,
    activeGroups: groupDocs.filter((g) => g.status === "active").length,
    groupSummaries,
    directFriendBalances,
  };
}
