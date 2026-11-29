import type { Db } from "mongodb";

/**
 * Creates all required MongoDB indexes idempotently.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  // Users: unique 6-digit friendId, unique normalized mobile, unique normalized email when present
  await db.collection("users").createIndexes([
    { key: { friendId: 1 }, unique: true, name: "uniq_user_friend_id" },
    { key: { normalizedMobile: 1 }, unique: true, name: "uniq_normalized_mobile" },
    {
      key: { normalizedEmail: 1 },
      unique: true,
      sparse: true,
      name: "uniq_normalized_email_sparse",
    },
    { key: { fullName: "text" }, name: "text_fullname" },
  ]);

  // Sessions: tokenHash lookup and TTL expiration
  await db.collection("sessions").createIndexes([
    { key: { tokenHash: 1 }, unique: true, name: "uniq_session_token_hash" },
    { key: { userId: 1 }, name: "idx_session_user" },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "ttl_session_expires" },
  ]);

  // Friendships: prevent duplicates and speed up lookups
  await db.collection("friendships").createIndexes([
    {
      key: { requesterId: 1, receiverId: 1 },
      unique: true,
      name: "uniq_friendship_pair",
    },
    { key: { receiverId: 1, status: 1 }, name: "idx_friendship_receiver_status" },
    { key: { requesterId: 1, status: 1 }, name: "idx_friendship_requester_status" },
  ]);

  // Groups
  await db.collection("groups").createIndexes([
    { key: { createdBy: 1, status: 1 }, name: "idx_group_creator_status" },
    { key: { updatedAt: -1 }, name: "idx_group_updated" },
  ]);

  // Group Members: unique user per group
  await db.collection("groupMembers").createIndexes([
    {
      key: { groupId: 1, userId: 1 },
      unique: true,
      name: "uniq_group_member",
    },
    { key: { userId: 1, status: 1 }, name: "idx_member_user_status" },
    { key: { groupId: 1, status: 1 }, name: "idx_member_group_status" },
  ]);

  // Expenses: group/date & participant queries
  await db.collection("expenses").createIndexes([
    { key: { groupId: 1, status: 1, expenseDate: -1 }, name: "idx_expense_group_date" },
    { key: { "paidBy.userId": 1, status: 1 }, name: "idx_expense_payer" },
    { key: { "participants.userId": 1, status: 1 }, name: "idx_expense_participant" },
    { key: { expenseDate: -1 }, name: "idx_expense_date" },
  ]);

  // Settlements: group/date & user lookups
  await db.collection("settlements").createIndexes([
    { key: { groupId: 1, status: 1, paidAt: -1 }, name: "idx_settlement_group_date" },
    { key: { fromUserId: 1, status: 1 }, name: "idx_settlement_from" },
    { key: { toUserId: 1, status: 1 }, name: "idx_settlement_to" },
  ]);

  // Recurring Expenses
  await db.collection("recurringExpenses").createIndexes([
    { key: { isActive: 1, nextDueDate: 1 }, name: "idx_recurring_due" },
    { key: { groupId: 1, isActive: 1 }, name: "idx_recurring_group" },
  ]);

  // Recurring Expense Occurrences (idempotency guard)
  await db.collection("recurringExpenseOccurrences").createIndexes([
    {
      key: { recurringExpenseId: 1, periodKey: 1 },
      unique: true,
      name: "uniq_recurring_occurrence",
    },
    { key: { groupId: 1, scheduledDate: -1 }, name: "idx_occurrence_group" },
  ]);

  // Security Deposits
  await db.collection("securityDeposits").createIndexes([
    { key: { groupId: 1, createdAt: -1 }, name: "idx_deposit_group" },
  ]);

  // Expense Comments & Disputes
  await db.collection("expenseComments").createIndexes([
    { key: { expenseId: 1, createdAt: 1 }, name: "idx_comment_expense" },
  ]);
  await db.collection("expenseDisputes").createIndexes([
    { key: { expenseId: 1, status: 1 }, name: "idx_dispute_expense" },
    { key: { groupId: 1, status: 1 }, name: "idx_dispute_group" },
  ]);

  // Notifications
  await db.collection("notifications").createIndexes([
    { key: { userId: 1, isRead: 1, createdAt: -1 }, name: "idx_notif_user_read_date" },
  ]);

  // Audit Logs
  await db.collection("auditLogs").createIndexes([
    { key: { groupId: 1, createdAt: -1 }, name: "idx_audit_group" },
    { key: { entityType: 1, entityId: 1, createdAt: -1 }, name: "idx_audit_entity" },
    { key: { actorId: 1, createdAt: -1 }, name: "idx_audit_actor" },
  ]);

  // Personal Finance: Incomes, Personal Expenses, Budgets
  await db.collection("incomes").createIndexes([
    { key: { userId: 1, effectiveMonth: -1 }, name: "idx_income_user_month" },
    { key: { sharedWithGroupIds: 1, visibility: 1 }, name: "idx_income_shared_groups" },
  ]);
  await db.collection("personalExpenses").createIndexes([
    { key: { userId: 1, expenseDate: -1 }, name: "idx_personal_exp_user_date" },
  ]);
  await db.collection("personalBudgets").createIndexes([
    {
      key: { userId: 1, month: 1, category: 1 },
      unique: true,
      name: "uniq_budget_user_month_category",
    },
  ]);

  // AI Smart Insights & Snapshots
  await db.collection("aiInsights").createIndexes([
    {
      key: { userId: 1, month: 1, dedupeKey: 1 },
      unique: true,
      name: "uniq_insight_user_month_key",
    },
    { key: { userId: 1, month: 1, status: 1 }, name: "idx_insight_status" },
  ]);
  await db.collection("aiAnalysisSnapshots").createIndexes([
    {
      key: { userId: 1, month: 1 },
      unique: true,
      name: "uniq_snapshot_user_month",
    },
  ]);
}
