"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import jsPDF from "jspdf";

const Doughnut = dynamic(
  () => import("react-chartjs-2").then((m) => m.Doughnut),
  { ssr: false, loading: () => <Skeleton className="h-52 w-full" /> }
);
const Bar = dynamic(() => import("react-chartjs-2").then((m) => m.Bar), {
  ssr: false,
  loading: () => <Skeleton className="h-52 w-full" />,
});
import autoTable from "jspdf-autotable";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  HandCoins,
  LogOut,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  Receipt,
  Repeat,
  Settings,
  Shield,
  Sparkles,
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
import { formatCurrency, paiseToRupeesString } from "@/lib/utilities/money";
import {
  AddExpenseModal,
  type EditableExpense,
} from "@/components/expenses/AddExpenseModal";
import {
  SettleUpModal,
  type SettlementPrefill,
} from "@/components/settlements/SettleUpModal";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend
);

interface GroupMember {
  userId: string;
  friendId: string;
  fullName: string;
  mobileNumber: string;
  role: string;
  status: string;
  joinedAt: string;
}

interface HouseholdDetail {
  id: string;
  name: string;
  description?: string;
  address?: string;
  monthlyStartDay?: number;
  defaultRentPaise?: number;
  currency: string;
  status: string;
  createdBy: string;
  myRole: string;
  createdAt: string;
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
  dueDate?: string;
  billStatus?: string;
  billPaidAmountPaise?: number;
  isRecurring?: boolean;
  attachmentUrl?: string;
  notes?: string;
  createdBy: string;
  paidBy: { userId: string; fullName: string; amountPaise: number }[];
  participants: {
    userId: string;
    fullName: string;
    sharePaise: number;
    percentage?: number;
  }[];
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

type HouseholdTab =
  | "overview"
  | "expenses"
  | "balances"
  | "bills"
  | "members"
  | "recurring"
  | "reports"
  | "deposits"
  | "activity"
  | "settings";

function shiftMonth(ym: string, delta: number): string {
  const d = new Date(`${ym}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

function formatMonthLabel(ym: string): string {
  const d = new Date(`${ym}-01T00:00:00.000Z`);
  return d.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function HouseholdDashboard({ groupId }: { groupId: string }) {
  const router = useRouter();
  const currentYm = new Date().toISOString().slice(0, 7);

  const [userId, setUserId] = useState("");
  const [group, setGroup] = useState<HouseholdDetail | null>(null);
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [instructions, setInstructions] = useState<InstructionRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [prevMonthTotalPaise, setPrevMonthTotalPaise] = useState(0);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [recurring, setRecurring] = useState<RecurringItem[]>([]);
  const [deposits, setDeposits] = useState<DepositItem[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
  const [sharedIncomes, setSharedIncomes] = useState<
    { userId: string; fullName: string; totalSharedIncomePaise: number }[]
  >([]);
  const [friends, setFriends] = useState<
    { userId: string; friendId: string; fullName: string }[]
  >([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<HouseholdTab>("overview");
  const [selectedMonth, setSelectedMonth] = useState(currentYm);

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [defaultIsBill, setDefaultIsBill] = useState(false);
  const [editingExpense, setEditingExpense] = useState<EditableExpense | null>(
    null
  );
  const [settlePrefill, setSettlePrefill] = useState<SettlementPrefill | null>(
    null
  );
  const [inspectMemberId, setInspectMemberId] = useState<string | null>(null);

  // Invite
  const [inviteFriendId, setInviteFriendId] = useState("");
  const [selectedFriendToAdd, setSelectedFriendToAdd] = useState("");

  // Comments & Disputes
  const [commentExpenseId, setCommentExpenseId] = useState<string | null>(null);
  const [comments, setComments] = useState<
    { id: string; userId: string; userName: string; message: string }[]
  >([]);
  const [newComment, setNewComment] = useState("");
  const [disputeExpenseId, setDisputeExpenseId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState("");

  // Bill payment modal
  const [billPayExpense, setBillPayExpense] = useState<ExpenseRow | null>(null);
  const [billPayAmount, setBillPayAmount] = useState("");
  const [billPayMethod, setBillPayMethod] = useState<
    "upi" | "cash" | "bank_transfer" | "other"
  >("upi");

  // Recurring modal
  const [recOpen, setRecOpen] = useState(false);
  const [recTitle, setRecTitle] = useState("");
  const [recCategory, setRecCategory] = useState("Room Rent");
  const [recAmount, setRecAmount] = useState("");
  const [recFreq, setRecFreq] = useState<
    "weekly" | "monthly" | "quarterly" | "yearly"
  >("monthly");
  const [recStartDate, setRecStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  // Deposit & Refund modals
  const [depOpen, setDepOpen] = useState(false);
  const [depTotal, setDepTotal] = useState("");
  const [depDate, setDepDate] = useState(new Date().toISOString().slice(0, 10));
  const [refundDeposit, setRefundDeposit] = useState<DepositItem | null>(null);
  const [refundDeductions, setRefundDeductions] = useState("0");
  const [refundNotes, setRefundNotes] = useState("");

  // Settings form
  const [editName, setEditName] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editStartDay, setEditStartDay] = useState("1");

  const loadAll = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/groups/${groupId}/workspace?month=${selectedMonth}`
      );
      if (res.ok) {
        const d = await res.json();
        setUserId(d.user?.id || "");
        setGroup(d.group || null);
        setEditName(d.group?.name || "");
        setEditAddress(d.group?.address || "");
        setEditStartDay(String(d.group?.monthlyStartDay || 1));
        setBalances(d.balances || []);
        setInstructions(d.instructions || []);
        setExpenses(d.expenses || []);
        setPrevMonthTotalPaise(d.prevMonthTotalPaise || 0);
        setSettlements(d.settlements || []);
        setRecurring(d.recurringExpenses || []);
        setDeposits(d.deposits || []);
        setFriends(d.friends || []);
        setActivity(d.activity || []);
        setDisputes(d.disputes || []);
        setSharedIncomes(d.sharedIncomes || []);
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
    toast.success("Roommate invitation sent!");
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
    toast.success("Roommate invitation sent!");
    setSelectedFriendToAdd("");
    loadAll();
  };

  const handleRemoveMember = async (targetUserId: string, name: string) => {
    if (
      !confirm(
        `Remove ${name}? Historical expenses, settlements, and deposits remain preserved.`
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
    if (!confirm("Leave this household? Historical records remain preserved."))
      return;
    const res = await fetch(`/api/groups/${groupId}/members?self=true`, {
      method: "DELETE",
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Cannot leave household");
      return;
    }
    toast.success("You left the household");
    router.push("/households");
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
      toast.error(d.error || "Only the creator can delete");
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
      toast.error(d.error || "Failed");
      return;
    }
    toast.success("Dispute raised and roommates notified");
    setDisputeExpenseId(null);
    setDisputeReason("");
    loadAll();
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
    toast.success(`Bill status: ${d.billStatus}`);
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
    toast.success("Recurring template created!");
    setRecOpen(false);
    setRecTitle("");
    setRecAmount("");
    loadAll();
  };

  const handleCreateDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group) return;
    const activeMembers = group.members.filter((m) => m.status === "active");
    const totalPaise = Math.round(Number(depTotal) * 100);
    const basePaise = Math.floor(totalPaise / activeMembers.length);
    const rem = totalPaise % activeMembers.length;

    const contributions = activeMembers.map((m, idx) => ({
      userId: m.userId,
      amountRupees: ((basePaise + (idx < rem ? 1 : 0)) / 100).toFixed(2),
    }));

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
      toast.error(d.error || "Failed");
      return;
    }
    toast.success("Security deposit recorded!");
    setDepOpen(false);
    setDepTotal("");
    loadAll();
  };

  const handleRecordDepositRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundDeposit) return;
    const dedPaise = Math.round(Number(refundDeductions || 0) * 100);
    const refundablePaise = Math.max(0, refundDeposit.totalAmountPaise - dedPaise);
    const count = refundDeposit.contributions.length || 1;
    const base = Math.floor(refundablePaise / count);
    const rem = refundablePaise % count;

    const refundDistributions = refundDeposit.contributions.map((c, idx) => ({
      userId: c.userId,
      amountRupees: ((base + (idx < rem ? 1 : 0)) / 100).toFixed(2),
    }));

    const res = await fetch("/api/deposits", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        depositId: refundDeposit.id,
        deductionsRupees: refundDeductions || "0",
        deductionNotes: refundNotes,
        refundDistributions,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Refund failed");
      return;
    }
    toast.success("Deposit refund recorded!");
    setRefundDeposit(null);
    loadAll();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/groups/${groupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editName,
        address: editAddress,
        monthlyStartDay: Number(editStartDay) || 1,
      }),
    });
    if (res.ok) {
      toast.success("Household settings updated!");
      loadAll();
    } else {
      const d = await res.json();
      toast.error(d.error || "Update failed");
    }
  };

  const handleDeleteHousehold = async () => {
    if (
      !confirm(
        "Permanently delete this household and all its records? Only the creator can do this."
      )
    )
      return;
    const res = await fetch(`/api/groups/${groupId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Household deleted");
      router.push("/households");
    } else {
      const d = await res.json();
      toast.error(d.error || "Delete failed");
    }
  };

  const exportCsv = () => {
    if (expenses.length === 0) return;
    const headers = ["Date", "Title", "Category", "Total (INR)", "Paid By", "Status"];
    const rows = [
      headers.join(","),
      ...expenses.map((e) =>
        [
          e.expenseDate.slice(0, 10),
          `"${e.title.replace(/"/g, '""')}"`,
          `"${e.category}"`,
          paiseToRupeesString(e.totalAmountPaise),
          `"${e.paidBy.map((p) => p.fullName).join("; ")}"`,
          e.billStatus || "recorded",
        ].join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${group?.name || "household"}-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    if (expenses.length === 0 || !group) return;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(`${group.name} — ${formatMonthLabel(selectedMonth)}`, 14, 18);
    autoTable(doc, {
      startY: 26,
      head: [["Date", "Title", "Category", "Amount (INR)", "Paid By"]],
      body: expenses.map((e) => [
        e.expenseDate.slice(0, 10),
        e.title,
        e.category,
        paiseToRupeesString(e.totalAmountPaise),
        e.paidBy.map((p) => p.fullName).join(", "),
      ]),
    });
    doc.save(`${group.name}-${selectedMonth}.pdf`);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!group) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-[var(--muted-foreground)]">
          Household not found or you do not have access.
        </CardContent>
      </Card>
    );
  }

  const activeMembers = group.members.filter((m) => m.status === "active");
  const memberIdsInGroup = new Set(
    group.members.filter((m) => m.status !== "removed").map((m) => m.userId)
  );
  const invitableFriends = friends.filter((f) => !memberIdsInGroup.has(f.userId));

  // Selected month aggregations
  const monthTotalPaise = expenses.reduce((s, e) => s + e.totalAmountPaise, 0);
  const myMonthPaidPaise = expenses.reduce(
    (s, e) =>
      s + (e.paidBy.find((p) => p.userId === userId)?.amountPaise ?? 0),
    0
  );
  const myMonthSharePaise = expenses.reduce(
    (s, e) =>
      s + (e.participants.find((p) => p.userId === userId)?.sharePaise ?? 0),
    0
  );
  const myOverallNetPaise =
    balances.find((b) => b.userId === userId)?.netBalancePaise ?? 0;

  // Monthly category breakdown
  const catMap = new Map<string, number>();
  const memberMonthPaidMap = new Map<string, number>();
  const memberMonthShareMap = new Map<string, number>();
  for (const e of expenses) {
    catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.totalAmountPaise);
    for (const p of e.paidBy) {
      memberMonthPaidMap.set(
        p.userId,
        (memberMonthPaidMap.get(p.userId) ?? 0) + p.amountPaise
      );
    }
    for (const part of e.participants) {
      memberMonthShareMap.set(
        part.userId,
        (memberMonthShareMap.get(part.userId) ?? 0) + part.sharePaise
      );
    }
  }

  const categoryChartData = {
    labels: Array.from(catMap.keys()),
    datasets: [
      {
        data: Array.from(catMap.values()).map((v) => v / 100),
        backgroundColor: [
          "#2563EB",
          "#16A34A",
          "#F59E0B",
          "#DC2626",
          "#8B5CF6",
          "#06B6D4",
          "#EC4899",
          "#64748B",
        ],
      },
    ],
  };

  const memberChartData = {
    labels: activeMembers.map((m) => m.fullName),
    datasets: [
      {
        label: "Paid (₹)",
        data: activeMembers.map(
          (m) => (memberMonthPaidMap.get(m.userId) ?? 0) / 100
        ),
        backgroundColor: "#2563EB",
        borderRadius: 6,
      },
      {
        label: "Share (₹)",
        data: activeMembers.map(
          (m) => (memberMonthShareMap.get(m.userId) ?? 0) / 100
        ),
        backgroundColor: "#94A3B8",
        borderRadius: 6,
      },
    ],
  };

  const billsList = expenses.filter(
    (e) =>
      e.billStatus ||
      e.dueDate ||
      e.isRecurring ||
      /rent|electric|water|wi-?fi|internet|gas|maintenance/i.test(e.category)
  );

  const inspectedMember = activeMembers.find(
    (m) => m.userId === inspectMemberId
  );

  return (
    <div className="space-y-5">
      {/* 1. HOUSEHOLD HEADER */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  {group.name}
                </h1>
                <Badge variant="success">Rent & Monthly</Badge>
                <Badge variant={group.status === "active" ? "default" : "warning"}>
                  {group.status}
                </Badge>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)]">
                {group.address && (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" /> {group.address}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> Created{" "}
                  {new Date(group.createdAt).toLocaleDateString("en-IN")}
                </span>
                <span>{activeMembers.length} roommates</span>
              </div>
              {/* Member Avatars */}
              <div className="mt-3 flex flex-wrap gap-2">
                {activeMembers.map((m) => (
                  <span
                    key={m.userId}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-xs font-medium"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#2563EB] text-[10px] font-bold text-white">
                      {m.fullName.charAt(0).toUpperCase()}
                    </span>
                    {m.fullName}
                  </span>
                ))}
              </div>
            </div>

            {/* Dashboard Quick Actions */}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  setEditingExpense(null);
                  setDefaultIsBill(false);
                  setExpenseModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Add Expense
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingExpense(null);
                  setDefaultIsBill(true);
                  setExpenseModalOpen(true);
                }}
              >
                <Receipt className="h-4 w-4" /> Add Bill
              </Button>
              <Button
                size="sm"
                variant="success"
                onClick={() => setActiveTab("balances")}
              >
                <HandCoins className="h-4 w-4" /> Settle Up
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActiveTab("members")}
              >
                <UserPlus className="h-4 w-4" /> Add Roommate
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setActiveTab("settings")}
                aria-label="Household Settings"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. MONTH SELECTOR */}
      <Card>
        <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <span className="font-semibold text-sm px-2 min-w-[130px] text-center">
              {formatMonthLabel(selectedMonth)}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
            {selectedMonth !== currentYm && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSelectedMonth(currentYm)}
              >
                Current Month
              </Button>
            )}
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            Previous month ({shiftMonth(selectedMonth, -1)}):{" "}
            <span className="font-semibold text-[var(--foreground)]">
              {formatCurrency(prevMonthTotalPaise)}
            </span>
          </p>
        </CardContent>
      </Card>

      {/* 10-TAB NAVIGATION */}
      <div className="flex overflow-x-auto no-scrollbar gap-1 rounded-lg bg-[var(--muted)] p-1">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "expenses", label: `Expenses (${expenses.length})` },
            { id: "balances", label: "Balances & Settlements" },
            { id: "bills", label: `Bills (${billsList.length})` },
            { id: "members", label: `Members (${activeMembers.length})` },
            { id: "recurring", label: `Recurring (${recurring.length})` },
            { id: "reports", label: "Reports" },
            { id: "deposits", label: `Security Deposit (${deposits.length})` },
            { id: "activity", label: "Activity History" },
            { id: "settings", label: "Settings" },
          ] as { id: HouseholdTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === t.id
                ? "bg-[var(--card)] shadow-xs text-[var(--foreground)]"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* 3. Financial Summary Cards (2-col on mobile, 4-col on desktop) */}
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Card className="border-l-4 border-l-[#2563EB]">
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Total ({formatMonthLabel(selectedMonth)})
                </p>
                <p className="mt-1 text-lg sm:text-2xl font-bold">
                  {formatCurrency(monthTotalPaise)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  {expenses.length} expense{expenses.length === 1 ? "" : "s"}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Your Paid (Month)
                </p>
                <p className="mt-1 text-lg sm:text-2xl font-bold text-[#16A34A]">
                  {formatCurrency(myMonthPaidPaise)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  Contribution
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Your Share (Month)
                </p>
                <p className="mt-1 text-lg sm:text-2xl font-bold">
                  {formatCurrency(myMonthSharePaise)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  Portion of bills
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Overall Net Balance
                </p>
                <p
                  className={`mt-1 text-lg sm:text-2xl font-bold ${
                    myOverallNetPaise > 0
                      ? "text-[#16A34A]"
                      : myOverallNetPaise < 0
                      ? "text-[#DC2626]"
                      : ""
                  }`}
                >
                  {myOverallNetPaise > 0
                    ? `+${formatCurrency(myOverallNetPaise)}`
                    : formatCurrency(myOverallNetPaise)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  All-time outstanding
                </p>
              </CardContent>
            </Card>
          </div>

          {/* 7. Category & Member Charts (Lazy-loaded + Numerical Summaries) */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Category-wise Breakdown ({selectedMonth})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {catMap.size > 0 ? (
                  <>
                    <div className="h-56 flex items-center justify-center">
                      <Doughnut
                        data={categoryChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: {
                            legend: {
                              position: "bottom",
                              labels: { boxWidth: 12, font: { size: 11 } },
                            },
                          },
                        }}
                      />
                    </div>
                    <div className="divide-y divide-[var(--border)] text-xs pt-2 border-t border-[var(--border)]">
                      {Array.from(catMap.entries()).map(([cat, amt]) => (
                        <div key={cat} className="flex justify-between py-1.5">
                          <span className="text-[var(--muted-foreground)]">{cat}</span>
                          <span className="font-semibold">{formatCurrency(amt)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                    No expenses in {formatMonthLabel(selectedMonth)}.
                  </p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Member Contributions ({selectedMonth})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {expenses.length > 0 ? (
                  <>
                    <div className="h-56">
                      <Bar
                        data={memberChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: {
                            legend: {
                              position: "bottom",
                              labels: { boxWidth: 12, font: { size: 11 } },
                            },
                          },
                        }}
                      />
                    </div>
                    <div className="divide-y divide-[var(--border)] text-xs pt-2 border-t border-[var(--border)]">
                      {activeMembers.map((m) => (
                        <div key={m.userId} className="flex justify-between py-1.5">
                          <span className="font-medium">{m.fullName}</span>
                          <span>
                            Paid{" "}
                            <strong className="text-[#16A34A]">
                              {formatCurrency(memberMonthPaidMap.get(m.userId) ?? 0)}
                            </strong>{" "}
                            • Share{" "}
                            <strong>
                              {formatCurrency(memberMonthShareMap.get(m.userId) ?? 0)}
                            </strong>
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                    No contributions recorded in {formatMonthLabel(selectedMonth)}.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Who Pays Whom Preview + Upcoming Recurring + Recent Activity */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Who Pays Whom</CardTitle>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setActiveTab("balances")}
                >
                  Details
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                {instructions.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)] py-4">
                    All roommate balances are settled!
                  </p>
                ) : (
                  instructions.map((inst, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-[var(--border)] p-2.5"
                    >
                      <span>
                        <strong>{inst.fromUserName}</strong>{" "}
                        <ArrowRight className="inline h-3 w-3" />{" "}
                        <strong>{inst.toUserName}</strong>
                      </span>
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => setSettlePrefill({ ...inst, groupId })}
                      >
                        {formatCurrency(inst.amountPaise)}
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Upcoming Recurring</CardTitle>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setActiveTab("recurring")}
                >
                  Manage
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                {recurring.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)] py-4">
                    No recurring bills configured.
                  </p>
                ) : (
                  recurring.slice(0, 4).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border)] p-2.5"
                    >
                      <div>
                        <p className="font-medium">{r.title}</p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          Due {new Date(r.nextDueDate).toLocaleDateString("en-IN")} •{" "}
                          {r.frequency}
                        </p>
                      </div>
                      <Badge variant={r.isActive ? "success" : "secondary"}>
                        {formatCurrency(r.amountPaise)}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Recent Activity</CardTitle>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setActiveTab("activity")}
                >
                  All
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {activity.length === 0 ? (
                  <p className="text-[var(--muted-foreground)] py-4">
                    No recent activity.
                  </p>
                ) : (
                  activity.slice(0, 5).map((a) => (
                    <div key={a.id} className="border-b border-[var(--border)] pb-2 last:border-0">
                      <p>
                        <strong>{a.actorName}</strong>{" "}
                        {a.action.toLowerCase().replace(/_/g, " ")}
                      </p>
                      <p className="text-[var(--muted-foreground)]">
                        {new Date(a.createdAt).toLocaleString("en-IN")}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
          {/* Compact Smart Insights Widget */}
          <Card className="border-l-4 border-l-[#2563EB]">
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-5 w-5 text-[#2563EB] shrink-0" />
                <div className="text-sm">
                  <p className="font-semibold">SplitMate Smart Insights</p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    View automated spending alerts, rent-to-income insights, and
                    savings recommendations.
                  </p>
                </div>
              </div>
              <Link href="/insights">
                <Button size="sm" variant="outline">
                  Open Insights <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Optional Voluntarily Shared Roommate Income */}
          {sharedIncomes.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>
                  Voluntarily Shared Income ({formatMonthLabel(selectedMonth)})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {sharedIncomes.map((si) => {
                  const shareAmt = memberMonthShareMap.get(si.userId) ?? 0;
                  const pct =
                    si.totalSharedIncomePaise > 0
                      ? ((shareAmt / si.totalSharedIncomePaise) * 100).toFixed(1)
                      : "0.0";
                  return (
                    <div
                      key={si.userId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3"
                    >
                      <div>
                        <p className="font-semibold">{si.fullName}</p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          Household share is {pct}% of shared income
                        </p>
                      </div>
                      <span className="font-bold text-[#16A34A]">
                        {formatCurrency(si.totalSharedIncomePaise)}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: EXPENSES */}
      {activeTab === "expenses" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>
              Expenses — {formatMonthLabel(selectedMonth)} ({expenses.length})
            </CardTitle>
            <Button
              size="sm"
              onClick={() => {
                setEditingExpense(null);
                setDefaultIsBill(false);
                setExpenseModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Expense
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {expenses.length === 0 ? (
              <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
                No expenses recorded for {formatMonthLabel(selectedMonth)}.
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
                        {exp.attachmentUrl && (
                          <a
                            href={exp.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                          >
                            Receipt <ExternalLink className="h-3 w-3" />
                          </a>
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
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base mr-1">
                        {formatCurrency(exp.totalAmountPaise)}
                      </span>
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

      {/* TAB 3: BALANCES & SETTLEMENTS */}
      {activeTab === "balances" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Member-wise Financial Summary (Overall)</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Mobile Cards */}
              <div className="space-y-2.5 md:hidden">
                {balances.map((b) => (
                  <button
                    key={b.userId}
                    type="button"
                    onClick={() => setInspectMemberId(b.userId)}
                    className="w-full text-left rounded-lg border border-[var(--border)] p-3 hover:bg-[var(--muted)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm text-[#2563EB]">
                        {b.fullName}
                      </span>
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
                          ? `Receives ${formatCurrency(b.netBalancePaise)}`
                          : b.netBalancePaise < 0
                          ? `Owes ${formatCurrency(-b.netBalancePaise)}`
                          : "Settled"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex justify-between text-xs text-[var(--muted-foreground)]">
                      <span>Paid: {formatCurrency(b.totalPaidPaise)}</span>
                      <span>Share: {formatCurrency(b.totalSharePaise)}</span>
                    </div>
                  </button>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--muted-foreground)]">
                      <th className="pb-2">Roommate</th>
                      <th className="pb-2 text-right">Paid</th>
                      <th className="pb-2 text-right">Share</th>
                      <th className="pb-2 text-right">Net Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {balances.map((b) => (
                      <tr
                        key={b.userId}
                        onClick={() => setInspectMemberId(b.userId)}
                        className="cursor-pointer hover:bg-[var(--muted)]"
                      >
                        <td className="py-2.5 font-medium text-[#2563EB]">
                          {b.fullName}
                        </td>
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
                            ? `Receives ${formatCurrency(b.netBalancePaise)}`
                            : b.netBalancePaise < 0
                            ? `Owes ${formatCurrency(-b.netBalancePaise)}`
                            : "Settled"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2.5 text-xs text-[var(--muted-foreground)]">
                Tap any roommate to inspect their {formatMonthLabel(selectedMonth)}{" "}
                transactions.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Who Pays Whom & Settlement History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {instructions.length === 0 ? (
                <p className="py-4 text-center text-sm text-[var(--muted-foreground)]">
                  All roommate balances are settled!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {instructions.map((inst, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3 text-sm"
                    >
                      <span>
                        <strong>{inst.fromUserName}</strong>{" "}
                        <ArrowRight className="inline h-3.5 w-3.5 mx-1" />{" "}
                        <strong>{inst.toUserName}</strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">
                          {formatCurrency(inst.amountPaise)}
                        </span>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => setSettlePrefill({ ...inst, groupId })}
                        >
                          Record Payment
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-[var(--border)]">
                <h4 className="text-xs font-semibold text-[var(--muted-foreground)] mb-2">
                  Settlement History ({settlements.length})
                </h4>
                {settlements.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)]">
                    No settlements recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border)] text-xs">
                    {settlements.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between py-2"
                      >
                        <div>
                          <p className="font-medium">
                            {s.fromUserName} → {s.toUserName}
                          </p>
                          <p className="text-[var(--muted-foreground)] uppercase">
                            {s.paymentMethod} •{" "}
                            {new Date(s.paidAt).toLocaleDateString("en-IN")}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">
                            {formatCurrency(s.amountPaise)}
                          </span>
                          {s.createdBy === userId && (
                            <button
                              onClick={async () => {
                                if (!confirm("Delete this settlement?")) return;
                                const res = await fetch(
                                  `/api/settlements/${s.id}`,
                                  { method: "DELETE" }
                                );
                                if (res.ok) {
                                  toast.success("Settlement deleted");
                                  loadAll();
                                }
                              }}
                              className="text-[#DC2626]"
                              title="Delete settlement (creator only)"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: MONTHLY BILLS */}
      {activeTab === "bills" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>
              Monthly Bills — {formatMonthLabel(selectedMonth)}
            </CardTitle>
            <Button
              size="sm"
              onClick={() => {
                setEditingExpense(null);
                setDefaultIsBill(true);
                setExpenseModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Add Bill
            </Button>
          </CardHeader>
          <CardContent>
            {billsList.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No bills for {formatMonthLabel(selectedMonth)}.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {billsList.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{b.title}</span>
                        <Badge variant="secondary">{b.category}</Badge>
                        <Badge
                          variant={
                            b.billStatus === "paid"
                              ? "success"
                              : b.billStatus === "overdue"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {(b.billStatus || "pending").replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--muted-foreground)] mt-1">
                        Paid by {b.paidBy.map((p) => p.fullName).join(", ")}
                        {b.dueDate
                          ? ` • Due ${new Date(b.dueDate).toLocaleDateString(
                              "en-IN"
                            )}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">
                        {formatCurrency(b.totalAmountPaise)}
                      </span>
                      {b.billStatus !== "paid" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setBillPayExpense(b);
                            setBillPayAmount(
                              (
                                (b.totalAmountPaise -
                                  (b.billPaidAmountPaise ?? 0)) /
                                100
                              ).toFixed(2)
                            );
                          }}
                        >
                          Pay Bill
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: MEMBERS */}
      {activeTab === "members" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Roommates & Invitations</CardTitle>
            <Button size="sm" variant="outline" onClick={handleLeaveGroup}>
              <LogOut className="h-4 w-4" /> Leave Household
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
                          Invited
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
                          title="Remove roommate"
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

      {/* TAB 6: RECURRING EXPENSES */}
      {activeTab === "recurring" && (
        <Card>
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
            <CardTitle>Recurring Expenses</CardTitle>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const res = await fetch("/api/recurring/process", {
                    method: "POST",
                  });
                  if (res.ok) {
                    const d = await res.json();
                    toast.success(
                      d.processedCount > 0
                        ? `Generated ${d.processedCount} due recurring bill(s)!`
                        : "No due recurring bills right now."
                    );
                    loadAll();
                  }
                }}
              >
                Generate Due Bills
              </Button>
              <Button size="sm" onClick={() => setRecOpen(true)}>
                <Repeat className="h-4 w-4" /> New Recurring Bill
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {recurring.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No recurring templates configured yet.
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
                            if (!confirm("Delete this recurring bill?")) return;
                            const res = await fetch(`/api/recurring?id=${r.id}`, {
                              method: "DELETE",
                            });
                            if (res.ok) {
                              toast.success("Recurring bill deleted");
                              loadAll();
                            }
                          }}
                          className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                          title="Delete (creator only)"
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

      {/* TAB 7: REPORTS */}
      {activeTab === "reports" && (
        <Card>
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
            <CardTitle>Monthly Report ({formatMonthLabel(selectedMonth)})</CardTitle>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={exportCsv}
                disabled={expenses.length === 0}
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={exportPdf}
                disabled={expenses.length === 0}
              >
                <FileText className="h-4 w-4" /> PDF
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--border)] p-3.5">
                <h4 className="font-semibold mb-2">Category Totals</h4>
                {catMap.size === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)]">No data</p>
                ) : (
                  Array.from(catMap.entries()).map(([cat, amt]) => (
                    <div key={cat} className="flex justify-between py-1 text-xs">
                      <span>{cat}</span>
                      <span className="font-semibold">{formatCurrency(amt)}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-lg border border-[var(--border)] p-3.5">
                <h4 className="font-semibold mb-2">Roommate Totals (This Month)</h4>
                {activeMembers.map((m) => (
                  <div key={m.userId} className="flex justify-between py-1 text-xs">
                    <span>{m.fullName}</span>
                    <span>
                      Paid{" "}
                      <strong>
                        {formatCurrency(memberMonthPaidMap.get(m.userId) ?? 0)}
                      </strong>{" "}
                      / Share{" "}
                      <strong>
                        {formatCurrency(memberMonthShareMap.get(m.userId) ?? 0)}
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 8: SECURITY DEPOSIT */}
      {activeTab === "deposits" && (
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-base">
                        Total Deposit: {formatCurrency(d.totalAmountPaise)}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge>{d.status.replace("_", " ")}</Badge>
                        {d.status === "held" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRefundDeposit(d);
                              setRefundDeductions("0");
                              setRefundNotes("");
                            }}
                          >
                            Record Refund
                          </Button>
                        )}
                        {d.createdBy === userId && (
                          <button
                            onClick={async () => {
                              if (!confirm("Delete this deposit record?")) return;
                              const res = await fetch(`/api/deposits?id=${d.id}`, {
                                method: "DELETE",
                              });
                              if (res.ok) {
                                toast.success("Deposit deleted");
                                loadAll();
                              }
                            }}
                            className="rounded p-1 text-[#DC2626]"
                            title="Delete (creator only)"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Paid on {new Date(d.paidDate).toLocaleDateString("en-IN")}
                      {d.deductionsPaise > 0
                        ? ` • Deductions: ${formatCurrency(d.deductionsPaise)} (${
                            d.deductionNotes || ""
                          }) • Refunded: ${formatCurrency(d.refundAmountPaise)}`
                        : ""}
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

      {/* TAB 9: ACTIVITY HISTORY */}
      {activeTab === "activity" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Audit & Activity History</CardTitle>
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
                        <strong>{a.actorName}</strong>{" "}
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
            <CardContent className="space-y-3 text-sm">
              {disputes.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                  No disputes raised.
                </p>
              ) : (
                disputes.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-[var(--border)] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{d.expenseTitle}</span>
                      <Badge variant={d.status === "open" ? "danger" : "success"}>
                        {d.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {d.raisedByName}: {d.reason}
                    </p>
                    {d.status === "open" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const note = prompt("Resolution note:") || "Resolved";
                          const res = await fetch(
                            `/api/expenses/${d.expenseId}/disputes`,
                            {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                disputeId: d.id,
                                resolutionNote: note,
                              }),
                            }
                          );
                          if (res.ok) {
                            toast.success("Dispute resolved");
                            loadAll();
                          }
                        }}
                      >
                        Mark Resolved
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 10: SETTINGS */}
      {activeTab === "settings" && (
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle>Household Settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Household Name
                </label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Address</label>
                <Input
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Monthly Start Day (1–28)
                </label>
                <Input
                  type="number"
                  min="1"
                  max="28"
                  value={editStartDay}
                  onChange={(e) => setEditStartDay(e.target.value)}
                />
              </div>
              {group.myRole === "admin" && (
                <Button type="submit">Save Household Settings</Button>
              )}
            </form>

            {group.createdBy === userId && (
              <div className="pt-4 border-t border-[var(--border)]">
                <Button variant="destructive" onClick={handleDeleteHousehold}>
                  <Trash2 className="h-4 w-4" /> Delete Household (Creator Only)
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* MODALS */}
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
          defaultIsBill={defaultIsBill}
        />
      )}

      <SettleUpModal
        open={Boolean(settlePrefill)}
        onClose={() => setSettlePrefill(null)}
        onSuccess={loadAll}
        prefill={settlePrefill}
      />

      {/* Member Transaction Inspector Modal */}
      <Modal
        open={Boolean(inspectMemberId)}
        onClose={() => setInspectMemberId(null)}
        title={`${inspectedMember?.fullName || "Roommate"} — ${formatMonthLabel(
          selectedMonth
        )}`}
      >
        <div className="space-y-3 text-sm">
          {expenses
            .filter(
              (e) =>
                e.paidBy.some((p) => p.userId === inspectMemberId) ||
                e.participants.some((p) => p.userId === inspectMemberId)
            )
            .map((e) => {
              const paid =
                e.paidBy.find((p) => p.userId === inspectMemberId)
                  ?.amountPaise ?? 0;
              const share =
                e.participants.find((p) => p.userId === inspectMemberId)
                  ?.sharePaise ?? 0;
              return (
                <div
                  key={e.id}
                  className="flex justify-between border-b border-[var(--border)] pb-2"
                >
                  <div>
                    <p className="font-medium">{e.title}</p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {new Date(e.expenseDate).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="text-[#16A34A]">Paid: {formatCurrency(paid)}</p>
                    <p>Share: {formatCurrency(share)}</p>
                  </div>
                </div>
              );
            })}
        </div>
      </Modal>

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
            placeholder="Reason for dispute..."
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

      {/* Bill Payment Modal */}
      <Modal
        open={Boolean(billPayExpense)}
        onClose={() => setBillPayExpense(null)}
        title="Record Bill Payment to Provider"
      >
        <form onSubmit={submitBillPayment} className="space-y-4">
          <p className="text-xs text-[var(--muted-foreground)]">
            Updates <strong>{billPayExpense?.title}</strong> bill payment status
            without affecting roommate-to-roommate settlements.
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
              Record Payment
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
                placeholder="e.g. Room Rent"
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

      {/* Deposit Refund Modal */}
      <Modal
        open={Boolean(refundDeposit)}
        onClose={() => setRefundDeposit(null)}
        title="Record Security Deposit Refund"
      >
        <form onSubmit={handleRecordDepositRefund} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">
              Deductions (₹)
            </label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={refundDeductions}
              onChange={(e) => setRefundDeductions(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Deduction Notes
            </label>
            <Input
              placeholder="e.g. Painting & cleaning charges"
              value={refundNotes}
              onChange={(e) => setRefundNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRefundDeposit(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="success">
              Confirm Refund
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
