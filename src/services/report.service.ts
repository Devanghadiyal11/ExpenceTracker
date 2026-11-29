import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { toObjectId } from "@/lib/permissions/access";

export async function getExpenseReports(
  db: Db,
  userId: ObjectId,
  filters?: {
    startDate?: string;
    endDate?: string;
    groupId?: string;
    category?: string;
  }
) {
  const { expenses, groupMembers, groups } = getCollections(db);

  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const userGroupIds = memberships.map((m) => m.groupId);

  const query: Record<string, unknown> = { status: "active" };

  if (filters?.groupId) {
    const gId = toObjectId(filters.groupId, "groupId");
    if (userGroupIds.some((id) => id.equals(gId))) {
      query.groupId = gId;
    } else {
      return {
        monthlySpending: [],
        categoryBreakdown: [],
        groupBreakdown: [],
        totals: { totalAmountPaise: 0, totalPaidPaise: 0, totalSharePaise: 0, count: 0 },
        rows: [],
      };
    }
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

  if (filters?.startDate || filters?.endDate) {
    const dateRange: Record<string, Date> = {};
    if (filters.startDate) dateRange.$gte = new Date(filters.startDate);
    if (filters.endDate) dateRange.$lte = new Date(filters.endDate);
    query.expenseDate = dateRange;
  }

  const expDocs = await expenses
    .find(query)
    .sort({ expenseDate: -1 })
    .toArray();

  const groupDocs =
    userGroupIds.length > 0
      ? await groups.find({ _id: { $in: userGroupIds } }).toArray()
      : [];
  const groupMap = new Map(groupDocs.map((g) => [g._id.toHexString(), g.name]));

  const monthlyMap = new Map<string, number>();
  const categoryMap = new Map<string, number>();
  const groupSpendMap = new Map<string, number>();

  let totalAmountPaise = 0;
  let totalPaidPaise = 0;
  let totalSharePaise = 0;

  const rows = expDocs.map((e) => {
    totalAmountPaise += e.totalAmountPaise;
    const myPaid = e.paidBy.find((p) => p.userId.equals(userId))?.amountPaise ?? 0;
    const myShare =
      e.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0;
    totalPaidPaise += myPaid;
    totalSharePaise += myShare;

    const monthKey = e.expenseDate.toISOString().slice(0, 7); // YYYY-MM
    monthlyMap.set(monthKey, (monthlyMap.get(monthKey) ?? 0) + e.totalAmountPaise);
    categoryMap.set(e.category, (categoryMap.get(e.category) ?? 0) + e.totalAmountPaise);

    const gName = e.groupId
      ? groupMap.get(e.groupId.toHexString()) ?? "Group"
      : "Direct Friend";
    groupSpendMap.set(gName, (groupSpendMap.get(gName) ?? 0) + e.totalAmountPaise);

    return {
      id: e._id.toHexString(),
      date: e.expenseDate.toISOString().slice(0, 10),
      title: e.title,
      category: e.category,
      groupName: gName,
      totalAmountPaise: e.totalAmountPaise,
      myPaidPaise: myPaid,
      mySharePaise: myShare,
      splitType: e.splitType,
    };
  });

  const monthlySpending = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amountPaise]) => ({ month, amountPaise }));

  const categoryBreakdown = Array.from(categoryMap.entries())
    .sort(([, a], [, b]) => b - a)
    .map(([category, amountPaise]) => ({ category, amountPaise }));

  const groupBreakdown = Array.from(groupSpendMap.entries())
    .sort(([, a], [, b]) => b - a)
    .map(([groupName, amountPaise]) => ({ groupName, amountPaise }));

  return {
    monthlySpending,
    categoryBreakdown,
    groupBreakdown,
    totals: {
      totalAmountPaise,
      totalPaidPaise,
      totalSharePaise,
      count: expDocs.length,
    },
    rows,
  };
}
