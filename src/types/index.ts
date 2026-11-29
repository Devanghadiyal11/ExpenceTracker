import type { ObjectId } from "mongodb";

export type UserRole = "user" | "admin";

export interface UserDoc {
  _id: ObjectId;
  friendId: string; // Unique 6-digit permanent Friend ID
  fullName: string;
  mobileNumber: string;
  normalizedMobile: string;
  email?: string;
  normalizedEmail?: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  profileImage?: string;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeUser {
  id: string;
  friendId: string;
  fullName: string;
  mobileNumber: string;
  normalizedMobile: string;
  email?: string;
  role: UserRole;
  isActive: boolean;
  profileImage?: string;
  createdAt: string;
}

export interface SessionDoc {
  _id: ObjectId;
  userId: ObjectId;
  tokenHash: string;
  rememberMe: boolean;
  expiresAt: Date;
  createdAt: Date;
  userAgent?: string;
  ipAddress?: string;
}

export type FriendshipStatus = "pending" | "accepted" | "rejected";

export interface FriendshipDoc {
  _id: ObjectId;
  requesterId: ObjectId;
  receiverId: ObjectId;
  status: FriendshipStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type GroupModuleType = "TEMPORARY" | "MONTHLY";

export type GroupType =
  | "trip"
  | "rent"
  | "household"
  | "food"
  | "party"
  | "shopping"
  | "general"
  | "custom";

export type GroupStatus = "active" | "archived";

export interface GroupDoc {
  _id: ObjectId;
  moduleType: GroupModuleType;
  name: string;
  description?: string;
  groupType: GroupType;
  category?: string;
  location?: string; // Temporary Plans
  address?: string; // Monthly Households
  monthlyStartDay?: number; // 1-28 for Monthly Households
  defaultRentPaise?: number; // Optional default rent for Monthly Households
  currency: string;
  createdBy: ObjectId;
  startDate?: Date;
  endDate?: Date;
  imageUrl?: string;
  status: GroupStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type GroupMemberRole = "admin" | "member";
export type GroupMemberStatus = "invited" | "active" | "removed";

export interface GroupMemberDoc {
  _id: ObjectId;
  groupId: ObjectId;
  userId: ObjectId;
  role: GroupMemberRole;
  joinedAt: Date;
  status: GroupMemberStatus;
}

export type SplitType = "equal" | "unequal" | "percentage" | "exact";

export interface PayerShare {
  userId: ObjectId;
  amountPaise: number;
}

export interface ParticipantShare {
  userId: ObjectId;
  sharePaise: number;
  percentage?: number;
}

export type ExpenseStatus = "active" | "deleted";
export type BillPaymentStatus = "pending" | "partially_paid" | "paid" | "overdue";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "other";

export interface BillPaymentRecord {
  _id: ObjectId;
  paidByUserId: ObjectId;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paidAt: Date;
  referenceNumber?: string;
  attachmentUrl?: string;
}

export interface ExpenseDoc {
  _id: ObjectId;
  groupId?: ObjectId;
  title: string;
  description?: string;
  category: string;
  totalAmountPaise: number;
  currency: string;
  paidBy: PayerShare[];
  participants: ParticipantShare[];
  splitType: SplitType;
  expenseDate: Date;
  dueDate?: Date;
  billStatus?: BillPaymentStatus;
  billPaidAmountPaise?: number;
  billPayments?: BillPaymentRecord[];
  isRecurring?: boolean;
  recurringExpenseId?: ObjectId;
  occurrenceId?: ObjectId;
  notes?: string;
  attachmentUrl?: string;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  status: ExpenseStatus;
}

export type SettlementStatus = "pending" | "completed" | "cancelled";

export interface SettlementDoc {
  _id: ObjectId;
  groupId?: ObjectId;
  fromUserId: ObjectId;
  toUserId: ObjectId;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  status: SettlementStatus;
  paidAt: Date;
  referenceNumber?: string;
  notes?: string;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type RecurringFrequency = "weekly" | "monthly" | "quarterly" | "yearly";

export interface RecurringExpenseDoc {
  _id: ObjectId;
  groupId: ObjectId;
  title: string;
  description?: string;
  category: string;
  amountPaise: number;
  currency: string;
  frequency: RecurringFrequency;
  paidBy: PayerShare[];
  participants: ParticipantShare[];
  splitType: SplitType;
  startDate: Date;
  endDate?: Date;
  nextDueDate: Date;
  dueDayOfMonth?: number;
  reminderDaysBefore?: number;
  requireReview?: boolean;
  isActive: boolean;
  isCancelled?: boolean;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface RecurringExpenseOccurrenceDoc {
  _id: ObjectId;
  recurringExpenseId: ObjectId;
  groupId: ObjectId;
  periodKey: string; // e.g., "2026-11" or "2026-11-29"
  expenseId: ObjectId;
  scheduledDate: Date;
  createdAt: Date;
}

export type SecurityDepositStatus = "held" | "partially_refunded" | "refunded";

export interface SecurityDepositContribution {
  userId: ObjectId;
  amountPaise: number;
  paidAt: Date;
}

export interface SecurityDepositRefund {
  userId: ObjectId;
  amountPaise: number;
  refundedAt: Date;
}

export interface SecurityDepositDoc {
  _id: ObjectId;
  groupId: ObjectId;
  totalAmountPaise: number;
  contributions: SecurityDepositContribution[];
  deductionsPaise: number;
  deductionNotes?: string;
  refundAmountPaise: number;
  refundDistributions: SecurityDepositRefund[];
  status: SecurityDepositStatus;
  paidDate: Date;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpenseCommentDoc {
  _id: ObjectId;
  expenseId: ObjectId;
  groupId?: ObjectId;
  userId: ObjectId;
  message: string;
  createdAt: Date;
}

export type DisputeStatus = "open" | "resolved";

export interface ExpenseDisputeDoc {
  _id: ObjectId;
  expenseId: ObjectId;
  groupId?: ObjectId;
  raisedBy: ObjectId;
  reason: string;
  status: DisputeStatus;
  resolutionNote?: string;
  resolvedBy?: ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationType =
  | "group_invite"
  | "group_invite_accepted"
  | "friend_request"
  | "friend_accepted"
  | "expense_added"
  | "expense_updated"
  | "expense_deleted"
  | "recurring_generated"
  | "bill_due"
  | "bill_overdue"
  | "settlement_recorded"
  | "payment_reminder"
  | "expense_disputed"
  | "member_changed";

export interface NotificationDoc {
  _id: ObjectId;
  userId: ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityId?: ObjectId;
  isRead: boolean;
  createdAt: Date;
}

export interface AuditLogDoc {
  _id: ObjectId;
  actorId: ObjectId;
  groupId?: ObjectId;
  action: string;
  entityType: string;
  entityId: ObjectId;
  previousData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
  createdAt: Date;
}

export interface MemberBalance {
  userId: string;
  fullName?: string;
  totalPaidPaise: number;
  totalSharePaise: number;
  settlementsPaidPaise: number;
  settlementsReceivedPaise: number;
  netBalancePaise: number;
}

export interface SettlementInstruction {
  fromUserId: string;
  fromUserName?: string;
  toUserId: string;
  toUserName?: string;
  amountPaise: number;
}

export type IncomeCategory =
  | "salary"
  | "part_time"
  | "freelance"
  | "business"
  | "other";

export type IncomeFrequency = "monthly" | "weekly" | "yearly" | "one_time";
export type IncomeStatus = "expected" | "received" | "cancelled";
export type IncomeVisibility = "private" | "shared";

export interface IncomeDoc {
  _id: ObjectId;
  userId: ObjectId;
  sourceName: string;
  category: IncomeCategory;
  amountPaise: number;
  currency: string;
  frequency: IncomeFrequency;
  status: IncomeStatus;
  expectedDate: Date;
  receivedDate?: Date;
  effectiveMonth: string; // YYYY-MM
  description?: string;
  visibility: IncomeVisibility;
  sharedWithGroupIds?: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PersonalExpenseDoc {
  _id: ObjectId;
  userId: ObjectId;
  title: string;
  category: string;
  amountPaise: number;
  expenseDate: Date;
  isCommitment: boolean;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PersonalBudgetDoc {
  _id: ObjectId;
  userId: ObjectId;
  month: string; // YYYY-MM
  category: string;
  limitPaise: number;
  createdAt: Date;
  updatedAt: Date;
}

export type InsightCategory =
  | "spending"
  | "income"
  | "savings"
  | "budget"
  | "alert"
  | "prediction"
  | "household";

export type InsightPriority = "high" | "medium" | "low";
export type InsightStatus = "new" | "viewed" | "applied" | "dismissed";

export interface AiInsightDoc {
  _id: ObjectId;
  userId: ObjectId;
  month: string; // YYYY-MM
  dedupeKey: string;
  category: InsightCategory;
  title: string;
  explanation: string;
  supportingFigures: string[];
  whyGenerated: string;
  suggestedAction: string;
  potentialImpactPaise?: number;
  priority: InsightPriority;
  status: InsightStatus;
  source: "rule" | "ai";
  generatedAt: Date;
  updatedAt: Date;
}

export interface AiAnalysisSnapshotDoc {
  _id: ObjectId;
  userId: ObjectId;
  month: string;
  healthScore: number;
  healthBreakdown: {
    savingsScore: number;
    budgetScore: number;
    rentBurdenScore: number;
    timelinessScore: number;
  };
  metrics: Record<string, unknown>;
  predictions: {
    insufficientHistory: boolean;
    estimatedNextMonthExpensePaise: number;
    upcomingRecurringPaise: number;
    estimatedRemainingAfterCommitmentsPaise: number;
    message: string;
  };
  isAiEnhanced: boolean;
  generatedAt: Date;
}
