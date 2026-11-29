"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Repeat,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";
import {
  AddExpenseModal,
  type EditableExpense,
} from "@/components/expenses/AddExpenseModal";
import {
  SettleUpModal,
  type SettlementPrefill,
} from "@/components/settlements/SettleUpModal";

interface GroupMember {
  userId: string;
  friendId: string;
  fullName: string;
  mobileNumber: string;
  role: string;
  status: string;
  joinedAt: string;
}

interface GroupDetail {
  id: string;
  moduleType: "TEMPORARY" | "MONTHLY";
  name: string;
  description?: string;
  groupType: string;
  category?: string;
  location?: string;
  address?: string;
  monthlyStartDay?: number;
  defaultRentPaise?: number;
  currency: string;
  status: string;
  createdBy: string;
  myRole: string;
  startDate?: string;
  endDate?: string;
  members: GroupMember[];
}

interface BalanceRow {
  userId: string;
  fullName?: string;
  totalPaidPaise: number;
  totalSharePaise: number;
  netBalancePaise: number;
}

interface InstructionRow {
  fromUserId: string;
  fromUserName?: string;
  toUserId: string;
  toUserName?: string;
  amountPaise: number;
}

interface ExpenseRow {
  id: string;
  title: string;
  category: string;
  totalAmountPaise: number;
  splitType: "equal" | "unequal" | "percentage" | "exact";
  expenseDate: string;
  billStatus?: string;
  billPaidAmountPaise?: number;
  isRecurring?: boolean;
  notes?: string;
  createdBy: string;
  paidBy: { userId: string; fullName: string; amountPaise: number }[];
  participants: { userId: string; fullName: string; sharePaise: number; percentage?: number }[];
}

interface SettlementRow {
  id: string;
  fromUserName: string;
  toUserName: string;
  amountPaise: number;
  paymentMethod: string;
  status: string;
  paidAt: string;
  createdBy: string;
}

interface RecurringItem {
  id: string;
  title: string;
  category: string;
  amountPaise: number;
  frequency: string;
  nextDueDate: string;
  isActive: boolean;
  createdBy: string;
}

interface DepositItem {
  id: string;
  totalAmountPaise: number;
  deductionsPaise: number;
  deductionNotes?: string;
  refundAmountPaise: number;
  status: string;
  paidDate: string;
  createdBy: string;
  contributions: { userId: string; fullName: string; amountPaise: number }[];
  refundDistributions: { userId: string; fullName: string; amountPaise: number }[];
}

interface ActivityItem {
  id: string;
  actorName: string;
  action: string;
  newData?: Record<string, unknown>;
  createdAt: string;
}

interface DisputeItem {
  id: string;
  expenseId: string;
  expenseTitle: string;
  raisedByName: string;
  reason: string;
  status: string;
  resolutionNote?: string;
  createdAt: string;
}

function shiftMonth(ym: string, delta: number): string {
  const d = new Date(`${ym}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

export function GroupWorkspace({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [instructions, setInstructions] = useState<InstructionRow[]>([]);
  const [totalGroupExpensePaise, setTotalGroupExpensePaise] = useState(0);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [prevMonthTotalPaise, setPrevMonthTotalPaise] = useState(0);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [recurring, setRecurring] = useState<RecurringItem[]>([]);
  const [deposits, setDeposits] = useState<DepositItem[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
  const [friends, setFriends] = useState<{ userId: string; friendId: string; fullName: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<
    "overview" | "expenses" | "recurring" | "deposits" | "members" | "activity"
  >("overview");
  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );

  // Modals & action states
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<EditableExpense | null>(null);
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupLocation, setEditGroupLocation] = useState("");
  const [editGroupDesc, setEditGroupDesc] = useState("");
  const [settlePrefill, setSettlePrefill] = useState<SettlementPrefill | null>(null);
  const [inviteFriendId, setInviteFriendId] = useState("");
  const [selectedFriendToAdd, setSelectedFriendToAdd] = useState("");

  // Comment & Dispute modals
  const [commentExpenseId, setCommentExpenseId] = useState<string | null>(null);
  const [comments, setComments] = useState<{ id: string; userId: string; userName: string; message: string; createdAt: string }[]>([]);
  const [newComment, setNewComment] = useState("");
  const [disputeExpenseId, setDisputeExpenseId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState("");

  // Bill payment modal (Monthly)
  const [billPayExpense, setBillPayExpense] = useState<ExpenseRow | null>(null);
  const [billPayAmount, setBillPayAmount] = useState("");
  const [billPayMethod, setBillPayMethod] = useState<"upi" | "cash" | "bank_transfer" | "other">("upi");

  // Recurring modal
  const [recOpen, setRecOpen] = useState(false);
  const [recTitle, setRecTitle] = useState("");
  const [recCategory, setRecCategory] = useState("Room Rent");
  const [recAmount, setRecAmount] = useState("");
  const [recFreq, setRecFreq] = useState<"weekly" | "monthly" | "quarterly" | "yearly">("monthly");
  const [recStartDate, setRecStartDate] = useState(new Date().toISOString().slice(0, 10));

  // Deposit modal
  const [depOpen, setDepOpen] = useState(false);
  const [depTotal, setDepTotal] = useState("");
  const [depDate, setDepDate] = useState(new Date().toISOString().slice(0, 10));

  const loadAll = useCallback(async () => {
    try {
      const [meRes, grpRes, setRes, frRes, actRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch(`/api/groups/${groupId}`),
        fetch(`/api/settlements?groupId=${groupId}`),
        fetch("/api/friends"),
        fetch(`/api/groups/${groupId}/activity`),
      ]);

      if (meRes.ok) {
        const me = await meRes.json();
        setUserId(me.user.id);
      }

      let isMonthly = false;
      if (grpRes.ok) {
        const gData = await grpRes.json();
        setGroup(gData.group);
        isMonthly = gData.group?.moduleType === "MONTHLY";
        setBalances(gData.balances || []);
        setInstructions(gData.instructions || []);
        setTotalGroupExpensePaise(gData.totalGroupExpensePaise || 0);
      }

      const expUrl = isMonthly
        ? `/api/expenses?groupId=${groupId}&month=${selectedMonth}`
        : `/api/expenses?groupId=${groupId}`;
      const expRes = await fetch(expUrl);
      if (expRes.ok) {
        const eData = await expRes.json();
        setExpenses(eData.expenses || []);
      }

      if (isMonthly) {
        const prevYm = shiftMonth(selectedMonth, -1);
        const [recRes, depRes, prevExpRes] = await Promise.all([
          fetch(`/api/recurring?groupId=${groupId}`),
          fetch(`/api/deposits?groupId=${groupId}`),
          fetch(`/api/expenses?groupId=${groupId}&month=${prevYm}`),
        ]);
        if (recRes.ok) {
          const r = await recRes.json();
          setRecurring(r.recurringExpenses || []);
        }
        if (depRes.ok) {
          const d = await depRes.json();
          setDeposits(d.deposits || []);
        }
        if (prevExpRes.ok) {
          const pe = await prevExpRes.json();
          const prevList: ExpenseRow[] = pe.expenses || [];
          setPrevMonthTotalPaise(
            prevList.reduce((s, e) => s + e.totalAmountPaise, 0)
          );
        }
      }

      if (setRes.ok) {
        const sData = await setRes.json();
        setSettlements(sData.settlements || []);
      }
      if (frRes.ok) {
        const fData = await frRes.json();
        setFriends(fData.friends || []);
      }
      if (actRes.ok) {
        const aData = await actRes.json();
        setActivity(aData.activity || []);
        setDisputes(aData.disputes || []);
      }
    } finally {
      setLoading(false);
    }
  }, [groupId, selectedMonth]);

  useEffect(() => {
    void Promise.resolve().then(() => loadAll());
  }, [loadAll]);

  const handleInviteByFriendId = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/groups/${groupId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendId: inviteFriendId }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to invite");
      return;
    }
    toast.success("Invitation sent! User must accept before joining.");
    setInviteFriendId("");
    loadAll();
  };

  const handleAddFriendMember = async () => {
    if (!selectedFriendToAdd) return;
    const res = await fetch(`/api/groups/${groupId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: selectedFriendToAdd }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to invite");
      return;
    }
    toast.success("Invitation sent!");
    setSelectedFriendToAdd("");
    loadAll();
  };

  const handleRemoveMember = async (targetUserId: string, name: string) => {
    if (
      !confirm(
        `Remove ${name}? Historical expenses, settlements, and security deposits remain preserved.`
      )
    )
      return;
    const res = await fetch(
      `/api/groups/${groupId}/members?userId=${targetUserId}`,
      { method: "DELETE" }
    );
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed");
      return;
    }
    toast.success(`${name} removed`);
    loadAll();
  };

  const handleLeaveGroup = async () => {
    if (!confirm("Leave this group? Historical financial records remain preserved."))
      return;
    const res = await fetch(`/api/groups/${groupId}/members?self=true`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Cannot leave group");
      return;
    }
    toast.success("You left the group");
    router.push("/dashboard");
  };

  const handleArchiveToggle = async () => {
    if (!group) return;
    const nextStatus = group.status === "archived" ? "active" : "archived";
    if (
      nextStatus === "archived" &&
      !confirm(
        "Archive this Temporary Plan? Historical expenses and unpaid balances remain viewable."
      )
    )
      return;
    const res = await fetch(`/api/groups/${groupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast.success(
        nextStatus === "archived" ? "Plan archived" : "Plan reactivated"
      );
      loadAll();
    }
  };

  const handleUpdateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group) return;
    const res = await fetch(`/api/groups/${groupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editGroupName,
        description: editGroupDesc,
        ...(group.moduleType === "MONTHLY"
          ? { address: editGroupLocation }
          : { location: editGroupLocation }),
      }),
    });
    if (res.ok) {
      toast.success("Updated successfully!");
      setEditGroupOpen(false);
      loadAll();
    } else {
      const d = await res.json();
      toast.error(d.error || "Update failed");
    }
  };

  const handleDeleteGroup = async () => {
    if (
      !confirm(
        "Permanently delete this group and all its records? Only the creator can do this."
      )
    )
      return;
    const res = await fetch(`/api/groups/${groupId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Deleted");
      router.push(group?.moduleType === "MONTHLY" ? "/households" : "/plans");
    } else {
      const d = await res.json();
      toast.error(d.error || "Delete failed");
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!confirm("Delete this expense? Balances will recalculate automatically."))
      return;
    const res = await fetch(`/api/expenses/${expenseId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Expense deleted");
      loadAll();
    } else {
      const d = await res.json();
      toast.error(d.error || "Failed");
    }
  };

  const openComments = async (expenseId: string) => {
    setCommentExpenseId(expenseId);
    const res = await fetch(`/api/expenses/${expenseId}/comments`);
    if (res.ok) {
      const d = await res.json();
      setComments(d.comments || []);
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentExpenseId || !newComment.trim()) return;
    const res = await fetch(`/api/expenses/${commentExpenseId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: newComment }),
    });
    if (res.ok) {
      setNewComment("");
      openComments(commentExpenseId);
    }
  };

  const submitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeExpenseId) return;
    const res = await fetch(`/api/expenses/${disputeExpenseId}/disputes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: disputeReason }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to raise dispute");
      return;
    }
    toast.success("Dispute raised and group notified");
    setDisputeExpenseId(null);
    setDisputeReason("");
    loadAll();
  };

  const resolveDispute = async (disputeId: string, expenseId: string) => {
    const note = prompt("Enter resolution note:") || "Resolved";
    const res = await fetch(`/api/expenses/${expenseId}/disputes`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ disputeId, resolutionNote: note }),
    });
    if (res.ok) {
      toast.success("Dispute resolved");
      loadAll();
    }
  };

  const submitBillPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billPayExpense) return;
    const res = await fetch(`/api/expenses/${billPayExpense.id}/bill-payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amountRupees: billPayAmount,
        paymentMethod: billPayMethod,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Payment failed");
      return;
    }
    toast.success(`Bill status updated: ${d.billStatus}`);
    setBillPayExpense(null);
    setBillPayAmount("");
    loadAll();
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group) return;
    const activeMembers = group.members.filter((m) => m.status === "active");
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId,
        title: recTitle,
        category: recCategory,
        amountRupees: recAmount,
        frequency: recFreq,
        startDate: recStartDate,
        splitType: "equal",
        paidBy: [{ userId, amountRupees: recAmount }],
        participants: activeMembers.map((m) => ({ userId: m.userId })),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed");
      return;
    }
    toast.success("Recurring bill scheduled!");
    setRecOpen(false);
    setRecTitle("");
    setRecAmount("");
    loadAll();
  };

  const handleCreateDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group) return;
    const totalNum = Number(depTotal);
    const activeMembers = group.members.filter((m) => m.status === "active");
    const perMember = (totalNum / activeMembers.length).toFixed(2);
    // Adjust first member for any rounding paise difference
    const totalPaise = Math.round(totalNum * 100);
    const basePaise = Math.floor(totalPaise / activeMembers.length);
    const rem = totalPaise % activeMembers.length;

    const contributions = activeMembers.map((m, idx) => ({
      userId: m.userId,
      amountRupees: ((basePaise + (idx < rem ? 1 : 0)) / 100).toFixed(2),
    }));
    void perMember;

    const res = await fetch("/api/deposits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId,
        totalAmountRupees: depTotal,
        paidDate: depDate,
        contributions,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to record deposit");
      return;
    }
    toast.success("Security deposit recorded!");
    setDepOpen(false);
    setDepTotal("");
    loadAll();
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!group) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
          Group not found or you do not have access.
        </CardContent>
      </Card>
    );
  }

  const isMonthly = group.moduleType === "MONTHLY";
  const activeMembers = group.members.filter((m) => m.status === "active");
  const memberIdsInGroup = new Set(
    group.members.filter((m) => m.status !== "removed").map((m) => m.userId)
  );
  const invitableFriends = friends.filter((f) => !memberIdsInGroup.has(f.userId));

  const monthTotalPaise = expenses.reduce((s, e) => s + e.totalAmountPaise, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{group.name}</h1>
            <Badge variant={isMonthly ? "success" : "default"}>
              {isMonthly ? "Rent & Monthly" : "Temporary Plan"}
            </Badge>
            {group.status === "archived" && (
              <Badge variant="warning">Archived</Badge>
            )}
          </div>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            {group.location || group.address ? `${group.location || group.address} • ` : ""}
            Total all-time: <span className="font-semibold text-[var(--foreground)]">{formatCurrency(totalGroupExpensePaise)}</span>
            {" • "}
            {activeMembers.length} active {isMonthly ? "roommates" : "members"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {group.myRole === "admin" && (
            <Button
              variant="outline"
              onClick={() => {
                setEditGroupName(group.name);
                setEditGroupLocation(group.location || group.address || "");
                setEditGroupDesc(group.description || "");
                setEditGroupOpen(true);
              }}
            >
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          )}
          {group.createdBy === userId && (
            <Button variant="destructive" onClick={handleDeleteGroup}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          )}
          {!isMonthly && group.myRole === "admin" && (
            <Button variant="outline" onClick={handleArchiveToggle}>
              <Archive className="h-4 w-4" />
              {group.status === "archived" ? "Reactivate" : "Archive Plan"}
            </Button>
          )}
          <Button
            onClick={() => {
              setEditingExpense(null);
              setExpenseModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Expense
          </Button>
        </div>
      </div>

      {/* Monthly Household Dashboard */}
      {isMonthly && (() => {
        const rentPaise = expenses
          .filter((e) => /rent|accommodation/i.test(e.category))
          .reduce((s, e) => s + e.totalAmountPaise, 0);
        const utilityPaise = expenses
          .filter((e) =>
            /electric|water|wi-?fi|internet|gas|maintenance|cleaning/i.test(
              e.category
            )
          )
          .reduce((s, e) => s + e.totalAmountPaise, 0);
        const groceryPaise = expenses
          .filter((e) => /grocer|household|food|supplies/i.test(e.category))
          .reduce((s, e) => s + e.totalAmountPaise, 0);
        const pendingBills = expenses.filter(
          (e) =>
            e.billStatus === "pending" ||
            e.billStatus === "partially_paid" ||
            e.billStatus === "overdue"
        );
        const pendingPaise = pendingBills.reduce(
          (s, e) =>
            s + Math.max(0, e.totalAmountPaise - (e.billPaidAmountPaise ?? 0)),
          0
        );
        const monthLabel = new Date(
          `${selectedMonth}-01T00:00:00.000Z`
        ).toLocaleDateString("en-IN", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        });

        return (
          <div className="space-y-3">
            <Card>
              <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="font-semibold text-sm px-2 min-w-[125px] text-center">
                    {monthLabel}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
                <div className="text-xs text-[var(--muted-foreground)]">
                  Previous month ({shiftMonth(selectedMonth, -1)}):{" "}
                  <span className="font-semibold text-[var(--foreground)]">
                    {formatCurrency(prevMonthTotalPaise)}
                  </span>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
              <Card className="col-span-2 lg:col-span-1 border-l-4 border-l-[#2563EB]">
                <CardContent className="p-4">
                  <p className="text-xs text-[var(--muted-foreground)]">Month Total</p>
                  <p className="mt-1 text-xl font-bold">
                    {formatCurrency(monthTotalPaise)}
                  </p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {expenses.length} bill{expenses.length === 1 ? "" : "s"}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-[var(--muted-foreground)]">Monthly Rent</p>
                  <p className="mt-1 text-xl font-bold">
                    {formatCurrency(rentPaise)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-[var(--muted-foreground)]">Utility Bills</p>
                  <p className="mt-1 text-xl font-bold">
                    {formatCurrency(utilityPaise)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-[var(--muted-foreground)]">Groceries</p>
                  <p className="mt-1 text-xl font-bold">
                    {formatCurrency(groceryPaise)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-[var(--muted-foreground)]">Pending Bills</p>
                  <p
                    className={`mt-1 text-xl font-bold ${
                      pendingPaise > 0 ? "text-[#DC2626]" : "text-[#16A34A]"
                    }`}
                  >
                    {formatCurrency(pendingPaise)}
                  </p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {pendingBills.length} unpaid
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        );
      })()}

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1 rounded-lg bg-[var(--muted)] p-1">
        {[
          { id: "overview", label: "Balances & Settlements" },
          { id: "expenses", label: `Expenses (${expenses.length})` },
          ...(isMonthly
            ? [
                { id: "recurring", label: `Recurring (${recurring.length})` },
                { id: "deposits", label: `Security Deposit (${deposits.length})` },
              ]
            : []),
          { id: "members", label: `Members (${activeMembers.length})` },
          { id: "activity", label: `Activity & Disputes` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as typeof activeTab)}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === t.id
                ? "bg-[var(--card)] shadow-xs text-[var(--foreground)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: OVERVIEW & SETTLEMENTS */}
      {activeTab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Who Pays Whom</CardTitle>
            </CardHeader>
            <CardContent>
              {instructions.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                  All balances are settled!
                </p>
              ) : (
                <div className="space-y-3">
                  {instructions.map((inst, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3.5"
                    >
                      <div className="text-sm">
                        <span className="font-semibold">{inst.fromUserName}</span>
                        <ArrowRight className="inline h-3.5 w-3.5 mx-1.5 text-[var(--muted-foreground)]" />
                        <span className="font-semibold">{inst.toUserName}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">
                          {formatCurrency(inst.amountPaise)}
                        </span>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => setSettlePrefill({ ...inst, groupId })}
                        >
                          Settle
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {settlements.length > 0 && (
                <div className="mt-6 pt-4 border-t border-[var(--border)]">
                  <h4 className="text-xs font-semibold text-[var(--muted-foreground)] mb-2">
                    Recent Settlements
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    {settlements.slice(0, 5).map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2">
                        <span>
                          {s.fromUserName} → {s.toUserName} ({s.paymentMethod.toUpperCase()})
                        </span>
                        <span className="flex items-center gap-2 font-semibold">
                          {formatCurrency(s.amountPaise)}
                          {s.createdBy === userId && (
                            <button
                              onClick={async () => {
                                if (!confirm("Delete this settlement?")) return;
                                const res = await fetch(`/api/settlements/${s.id}`, {
                                  method: "DELETE",
                                });
                                if (res.ok) {
                                  toast.success("Settlement deleted");
                                  loadAll();
                                }
                              }}
                              className="text-[#DC2626] hover:underline"
                              title="Delete settlement"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Member Balances</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Mobile Cards */}
              <div className="space-y-2.5 md:hidden">
                {balances.map((b) => (
                  <div
                    key={b.userId}
                    className="rounded-lg border border-[var(--border)] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{b.fullName}</span>
                      <span
                        className={`text-sm font-bold ${
                          b.netBalancePaise > 0
                            ? "text-[#16A34A]"
                            : b.netBalancePaise < 0
                            ? "text-[#DC2626]"
                            : ""
                        }`}
                      >
                        {b.netBalancePaise > 0
                          ? `+${formatCurrency(b.netBalancePaise)}`
                          : formatCurrency(b.netBalancePaise)}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between text-xs text-[var(--muted-foreground)]">
                      <span>Paid: {formatCurrency(b.totalPaidPaise)}</span>
                      <span>Share: {formatCurrency(b.totalSharePaise)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--muted-foreground)]">
                      <th className="pb-2">Member</th>
                      <th className="pb-2 text-right">Paid</th>
                      <th className="pb-2 text-right">Share</th>
                      <th className="pb-2 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {balances.map((b) => (
                      <tr key={b.userId}>
                        <td className="py-2.5 font-medium">{b.fullName}</td>
                        <td className="py-2.5 text-right">
                          {formatCurrency(b.totalPaidPaise)}
                        </td>
                        <td className="py-2.5 text-right">
                          {formatCurrency(b.totalSharePaise)}
                        </td>
                        <td
                          className={`py-2.5 text-right font-semibold ${
                            b.netBalancePaise > 0
                              ? "text-[#16A34A]"
                              : b.netBalancePaise < 0
                              ? "text-[#DC2626]"
                              : ""
                          }`}
                        >
                          {b.netBalancePaise > 0
                            ? `+${formatCurrency(b.netBalancePaise)}`
                            : formatCurrency(b.netBalancePaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB: EXPENSES */}
      {activeTab === "expenses" && (
        <Card>
          <CardContent className="p-0">
            {expenses.length === 0 ? (
              <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                No expenses recorded for this period.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{exp.title}</span>
                        <Badge variant="secondary">{exp.category}</Badge>
                        {exp.isRecurring && <Badge>Recurring</Badge>}
                        {exp.billStatus && (
                          <Badge
                            variant={
                              exp.billStatus === "paid"
                                ? "success"
                                : exp.billStatus === "overdue"
                                ? "danger"
                                : "warning"
                            }
                          >
                            Bill: {exp.billStatus.replace("_", " ")}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-[var(--muted-foreground)] mt-1">
                        Paid by{" "}
                        {exp.paidBy
                          .map(
                            (p) => `${p.fullName} (${formatCurrency(p.amountPaise)})`
                          )
                          .join(", ")}{" "}
                        • {exp.splitType} •{" "}
                        {new Date(exp.expenseDate).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-base mr-1">
                        {formatCurrency(exp.totalAmountPaise)}
                      </span>
                      {isMonthly && exp.billStatus !== "paid" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setBillPayExpense(exp);
                            setBillPayAmount(
                              (
                                (exp.totalAmountPaise -
                                  (exp.billPaidAmountPaise ?? 0)) /
                                100
                              ).toFixed(2)
                            );
                          }}
                        >
                          Pay Bill
                        </Button>
                      )}
                      <button
                        onClick={() => openComments(exp.id)}
                        className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
                        title="Comments"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setDisputeExpenseId(exp.id)}
                        className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-amber-50 hover:text-amber-600"
                        title="Raise dispute"
                      >
                        <AlertTriangle className="h-4 w-4" />
                      </button>
                      {(exp.createdBy === userId || group.myRole === "admin") && (
                        <button
                          onClick={() => {
                            setEditingExpense({
                              id: exp.id,
                              groupId,
                              title: exp.title,
                              category: exp.category,
                              totalAmountPaise: exp.totalAmountPaise,
                              splitType: exp.splitType,
                              expenseDate: exp.expenseDate,
                              notes: exp.notes,
                              paidBy: exp.paidBy,
                              participants: exp.participants,
                            });
                            setExpenseModalOpen(true);
                          }}
                          className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
                          title="Edit expense"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {exp.createdBy === userId && (
                        <button
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                          title="Delete expense (creator only)"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB: RECURRING (MONTHLY) */}
      {activeTab === "recurring" && isMonthly && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recurring Bills</CardTitle>
            <Button size="sm" onClick={() => setRecOpen(true)}>
              <Repeat className="h-4 w-4" /> New Recurring Bill
            </Button>
          </CardHeader>
          <CardContent>
            {recurring.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No recurring bills scheduled yet (e.g., Monthly Rent, Wi-Fi, Maintenance).
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {recurring.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold">{r.title}</p>
                      <p className="text-xs text-[var(--muted-foreground)] capitalize">
                        {r.category} • {r.frequency} • Next due:{" "}
                        {new Date(r.nextDueDate).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">
                        {formatCurrency(r.amountPaise)}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await fetch("/api/recurring", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ id: r.id, isActive: !r.isActive }),
                          });
                          loadAll();
                        }}
                      >
                        {r.isActive ? "Pause" : "Resume"}
                      </Button>
                      {r.createdBy === userId && (
                        <button
                          onClick={async () => {
                            if (!confirm("Delete this recurring bill template?")) return;
                            const res = await fetch(`/api/recurring?id=${r.id}`, {
                              method: "DELETE",
                            });
                            if (res.ok) {
                              toast.success("Recurring bill deleted");
                              loadAll();
                            }
                          }}
                          className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                          title="Delete recurring bill"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB: SECURITY DEPOSIT (MONTHLY) */}
      {activeTab === "deposits" && isMonthly && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#2563EB]" /> Security Deposits
            </CardTitle>
            <Button size="sm" onClick={() => setDepOpen(true)}>
              <Plus className="h-4 w-4" /> Record Deposit
            </Button>
          </CardHeader>
          <CardContent>
            {deposits.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No security deposits recorded. Deposits are tracked separately from monthly expenses.
              </p>
            ) : (
              <div className="space-y-4">
                {deposits.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-[var(--border)] p-4 space-y-2 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-base">
                        Total Deposit: {formatCurrency(d.totalAmountPaise)}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge>{d.status.replace("_", " ")}</Badge>
                        {d.createdBy === userId && (
                          <button
                            onClick={async () => {
                              if (!confirm("Delete this security deposit record?")) return;
                              const res = await fetch(`/api/deposits?id=${d.id}`, {
                                method: "DELETE",
                              });
                              if (res.ok) {
                                toast.success("Security deposit deleted");
                                loadAll();
                              }
                            }}
                            className="rounded p-1 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                            title="Delete deposit"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Paid on {new Date(d.paidDate).toLocaleDateString("en-IN")}
                    </p>
                    <div className="pt-2 border-t border-[var(--border)] grid gap-1 text-xs">
                      {d.contributions.map((c) => (
                        <div key={c.userId} className="flex justify-between">
                          <span>{c.fullName} contributed</span>
                          <span className="font-medium">
                            {formatCurrency(c.amountPaise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB: MEMBERS */}
      {activeTab === "members" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Members & Invitations</CardTitle>
            <Button size="sm" variant="outline" onClick={handleLeaveGroup}>
              <LogOut className="h-4 w-4" /> Leave
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {group.myRole === "admin" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <form onSubmit={handleInviteByFriendId} className="flex gap-2">
                  <Input
                    placeholder="Invite by 6-digit Friend ID"
                    maxLength={6}
                    value={inviteFriendId}
                    onChange={(e) => setInviteFriendId(e.target.value)}
                    required
                  />
                  <Button type="submit" size="sm">
                    <UserPlus className="h-4 w-4" /> Invite
                  </Button>
                </form>
                {invitableFriends.length > 0 && (
                  <div className="flex gap-2">
                    <Select
                      value={selectedFriendToAdd}
                      onChange={(e) => setSelectedFriendToAdd(e.target.value)}
                    >
                      <option value="">Invite from friends...</option>
                      {invitableFriends.map((f) => (
                        <option key={f.userId} value={f.userId}>
                          {f.fullName} ({f.friendId})
                        </option>
                      ))}
                    </Select>
                    <Button
                      size="sm"
                      onClick={handleAddFriendMember}
                      disabled={!selectedFriendToAdd}
                    >
                      Invite
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="divide-y divide-[var(--border)]">
              {group.members.map((m) => (
                <div
                  key={m.userId}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {m.fullName}{" "}
                      {m.status === "invited" && (
                        <Badge variant="warning" className="ml-1">
                          Invited (Pending)
                        </Badge>
                      )}
                      {m.status === "removed" && (
                        <Badge variant="secondary" className="ml-1">
                          Left / Removed
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)] font-mono">
                      ID: {m.friendId} • Joined{" "}
                      {new Date(m.joinedAt).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={m.role === "admin" ? "default" : "secondary"}>
                      {m.role}
                    </Badge>
                    {group.myRole === "admin" &&
                      m.status === "active" &&
                      m.userId !== userId && (
                        <button
                          onClick={() => handleRemoveMember(m.userId, m.fullName)}
                          className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                          title="Remove member"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB: ACTIVITY & DISPUTES */}
      {activeTab === "activity" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Group Activity Feed</CardTitle>
            </CardHeader>
            <CardContent>
              {activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                  No activity logged yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)] text-sm">
                  {activity.map((a) => (
                    <div key={a.id} className="py-2.5">
                      <p>
                        <span className="font-semibold">{a.actorName}</span>{" "}
                        <span className="text-[var(--muted-foreground)]">
                          {a.action.toLowerCase().replace(/_/g, " ")}
                        </span>
                      </p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {new Date(a.createdAt).toLocaleString("en-IN")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Expense Disputes ({disputes.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {disputes.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                  No disputes raised.
                </p>
              ) : (
                <div className="space-y-3 text-sm">
                  {disputes.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-lg border border-[var(--border)] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{d.expenseTitle}</span>
                        <Badge
                          variant={d.status === "open" ? "danger" : "success"}
                        >
                          {d.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        Raised by {d.raisedByName}: {d.reason}
                      </p>
                      {d.resolutionNote && (
                        <p className="text-xs text-[#16A34A]">
                          Resolution: {d.resolutionNote}
                        </p>
                      )}
                      {d.status === "open" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resolveDispute(d.id, d.expenseId)}
                        >
                          Mark Resolved
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modals */}
      {userId && (
        <AddExpenseModal
          open={expenseModalOpen}
          onClose={() => {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
          onSuccess={loadAll}
          currentUserId={userId}
          groups={[
            {
              id: group.id,
              name: group.name,
              members: activeMembers.map((m) => ({
                userId: m.userId,
                fullName: m.fullName,
              })),
            },
          ]}
          defaultGroupId={group.id}
          editingExpense={editingExpense}
        />
      )}

      {/* Edit Group / Plan / Household Modal */}
      <Modal
        open={editGroupOpen}
        onClose={() => setEditGroupOpen(false)}
        title={`Edit ${isMonthly ? "Household" : "Plan"}`}
      >
        <form onSubmit={handleUpdateGroup} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Name *</label>
            <Input
              value={editGroupName}
              onChange={(e) => setEditGroupName(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              {isMonthly ? "Address" : "Location"}
            </label>
            <Input
              value={editGroupLocation}
              onChange={(e) => setEditGroupLocation(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Description</label>
            <Input
              value={editGroupDesc}
              onChange={(e) => setEditGroupDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditGroupOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>

      <SettleUpModal
        open={Boolean(settlePrefill)}
        onClose={() => setSettlePrefill(null)}
        onSuccess={loadAll}
        prefill={settlePrefill}
      />

      {/* Comments Modal */}
      <Modal
        open={Boolean(commentExpenseId)}
        onClose={() => setCommentExpenseId(null)}
        title="Expense Comments"
      >
        <div className="space-y-4">
          <div className="max-h-60 overflow-y-auto space-y-2">
            {comments.length === 0 ? (
              <p className="text-sm text-[var(--muted-foreground)] text-center py-4">
                No comments yet.
              </p>
            ) : (
              comments.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-2 rounded-lg bg-[var(--muted)] p-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-xs">{c.userName}</p>
                    <p className="mt-0.5">{c.message}</p>
                  </div>
                  {c.userId === userId && commentExpenseId && (
                    <button
                      onClick={async () => {
                        const res = await fetch(
                          `/api/expenses/${commentExpenseId}/comments?commentId=${c.id}`,
                          { method: "DELETE" }
                        );
                        if (res.ok) openComments(commentExpenseId);
                      }}
                      className="text-[#DC2626] p-1"
                      title="Delete comment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
          <form onSubmit={submitComment} className="flex gap-2">
            <Input
              placeholder="Write a comment..."
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              required
            />
            <Button type="submit">Post</Button>
          </form>
        </div>
      </Modal>

      {/* Dispute Modal */}
      <Modal
        open={Boolean(disputeExpenseId)}
        onClose={() => setDisputeExpenseId(null)}
        title="Raise Expense Dispute"
      >
        <form onSubmit={submitDispute} className="space-y-4">
          <Input
            placeholder="Why are you disputing this expense?"
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDisputeExpenseId(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive">
              Submit Dispute
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bill Payment Modal (Monthly) */}
      <Modal
        open={Boolean(billPayExpense)}
        onClose={() => setBillPayExpense(null)}
        title="Record Bill Payment to Provider"
      >
        <form onSubmit={submitBillPayment} className="space-y-4">
          <p className="text-xs text-[var(--muted-foreground)]">
            Recording a payment for <strong>{billPayExpense?.title}</strong>{" "}
            updates the bill&apos;s payment status without altering roommate-to-roommate
            settlements.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Amount (₹)</label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={billPayAmount}
                onChange={(e) => setBillPayAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Method</label>
              <Select
                value={billPayMethod}
                onChange={(e) =>
                  setBillPayMethod(
                    e.target.value as "upi" | "cash" | "bank_transfer" | "other"
                  )
                }
              >
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBillPayExpense(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="success">
              Record Bill Payment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Recurring Modal */}
      <Modal
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title="New Recurring Bill"
      >
        <form onSubmit={handleCreateRecurring} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Bill Name *</label>
              <Input
                placeholder="e.g. Monthly Rent"
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Amount (₹) *</label>
              <Input
                type="number"
                step="0.01"
                min="1"
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
              >
                <option value="Room Rent">Room Rent</option>
                <option value="Electricity">Electricity</option>
                <option value="Water">Water</option>
                <option value="Wi-Fi / Internet">Wi-Fi / Internet</option>
                <option value="Gas">Gas</option>
                <option value="Groceries">Groceries</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Cleaning">Cleaning</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Frequency</label>
              <Select
                value={recFreq}
                onChange={(e) =>
                  setRecFreq(
                    e.target.value as "weekly" | "monthly" | "quarterly" | "yearly"
                  )
                }
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Start Date</label>
              <Input
                type="date"
                value={recStartDate}
                onChange={(e) => setRecStartDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRecOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save Template</Button>
          </div>
        </form>
      </Modal>

      {/* Deposit Modal */}
      <Modal
        open={depOpen}
        onClose={() => setDepOpen(false)}
        title="Record Security Deposit"
      >
        <form onSubmit={handleCreateDeposit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">
                Total Deposit (₹) *
              </label>
              <Input
                type="number"
                step="0.01"
                min="1"
                placeholder="e.g. 20000"
                value={depTotal}
                onChange={(e) => setDepTotal(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Paid Date</label>
              <Input
                type="date"
                value={depDate}
                onChange={(e) => setDepDate(e.target.value)}
                required
              />
            </div>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            Split equally among all {activeMembers.length} active roommates.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDepOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save Deposit</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
