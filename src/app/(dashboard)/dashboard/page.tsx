"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  Copy,
  Home,
  Plane,
  Plus,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";
import { AddExpenseModal } from "@/components/expenses/AddExpenseModal";

interface OverviewData {
  totalExpensesPaise: number;
  totalPaidPaise: number;
  totalSharePaise: number;
  totalOwedToYouPaise: number;
  totalYouOwePaise: number;
  netBalancePaise: number;
}

interface GroupItem {
  id: string;
  moduleType: "TEMPORARY" | "MONTHLY";
  name: string;
  groupType: string;
  status: string;
  memberCount: number;
  totalExpensePaise: number;
}

interface InvitationItem {
  groupId: string;
  moduleType: "TEMPORARY" | "MONTHLY";
  name: string;
  location?: string;
  invitedByName: string;
}

interface RecentExpense {
  id: string;
  title: string;
  category: string;
  groupName?: string;
  totalAmountPaise: number;
  expenseDate: string;
  paidBy: { fullName: string }[];
}

export default function DashboardPage() {
  const [userId, setUserId] = useState("");
  const [friendId, setFriendId] = useState("");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [plans, setPlans] = useState<GroupItem[]>([]);
  const [households, setHouseholds] = useState<GroupItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [recentExpenses, setRecentExpenses] = useState<RecentExpense[]>([]);
  const [friends, setFriends] = useState<{ userId: string; fullName: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [meRes, balRes, grpRes, invRes, expRes, frRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/balances"),
        fetch("/api/groups"),
        fetch("/api/groups/invitations"),
        fetch("/api/expenses"),
        fetch("/api/friends"),
      ]);

      if (meRes.ok) {
        const me = await meRes.json();
        setUserId(me.user.id);
        setFriendId(me.user.friendId || "");
      }
      if (balRes.ok) setOverview(await balRes.json());
      if (grpRes.ok) {
        const g = await grpRes.json();
        const all: GroupItem[] = g.groups || [];
        setPlans(all.filter((x) => x.moduleType !== "MONTHLY"));
        setHouseholds(all.filter((x) => x.moduleType === "MONTHLY"));
      }
      if (invRes.ok) {
        const inv = await invRes.json();
        setInvitations(inv.invitations || []);
      }
      if (expRes.ok) {
        const d = await expRes.json();
        setRecentExpenses((d.expenses || []).slice(0, 6));
      }
      if (frRes.ok) {
        const f = await frRes.json();
        setFriends(f.friends || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  const handleInvitation = async (
    groupId: string,
    action: "accept" | "reject"
  ) => {
    const res = await fetch(`/api/groups/${groupId}/invitations`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      toast.success(
        action === "accept" ? "Invitation accepted!" : "Invitation declined"
      );
      loadData();
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Friend ID */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">SplitMate Dashboard</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Transparent shared expense tracking for Temporary Plans and Monthly Households.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {friendId && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(friendId);
                toast.success(`Copied Friend ID: ${friendId}`);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm hover:bg-[var(--muted)]"
            >
              <span className="text-[var(--muted-foreground)]">Friend ID:</span>
              <span className="font-mono font-bold text-[#2563EB]">{friendId}</span>
              <Copy className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            </button>
          )}
          <Button onClick={() => setExpenseModalOpen(true)}>
            <Plus className="h-4 w-4" /> Quick Add Expense
          </Button>
        </div>
      </div>

      {/* Pending Group / Household Invitations */}
      {invitations.length > 0 && (
        <Card className="border-blue-200 dark:border-blue-800">
          <CardHeader>
            <CardTitle>Pending Invitations ({invitations.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {invitations.map((inv) => (
              <div
                key={inv.groupId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--muted)] p-3 text-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{inv.name}</span>
                    <Badge>
                      {inv.moduleType === "MONTHLY"
                        ? "Rent & Monthly"
                        : "Temporary Plan"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Invited by {inv.invitedByName}
                    {inv.location ? ` • ${inv.location}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => handleInvitation(inv.groupId, "accept")}
                  >
                    <Check className="h-4 w-4" /> Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleInvitation(inv.groupId, "reject")}
                  >
                    <X className="h-4 w-4" /> Decline
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Two Primary Modules */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="border-l-4 border-l-[#2563EB]">
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB] dark:bg-blue-950">
                <Plane className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Temporary Plans</CardTitle>
                <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                  Trips, parties, outings, shopping & events
                </p>
              </div>
            </div>
            <Link href="/plans">
              <Button size="sm">
                Open <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {plans.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)] py-3">
                No temporary plans yet. Create one for your next trip or outing!
              </p>
            ) : (
              plans.slice(0, 3).map((p) => (
                <Link
                  key={p.id}
                  href={`/plans/${p.id}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--muted)]"
                >
                  <div>
                    <span className="font-medium">{p.name}</span>
                    <span className="ml-2 text-xs text-[var(--muted-foreground)]">
                      ({p.memberCount} members)
                    </span>
                  </div>
                  <span className="font-semibold">
                    {formatCurrency(p.totalExpensePaise)}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-[#16A34A]">
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-green-50 text-[#16A34A] dark:bg-green-950">
                <Home className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Rent & Monthly Expenses</CardTitle>
                <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                  Room rent, electricity, Wi-Fi, groceries & deposits
                </p>
              </div>
            </div>
            <Link href="/households">
              <Button size="sm" variant="success">
                Open <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {households.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)] py-3">
                No households yet. Create one for your room or flatmates!
              </p>
            ) : (
              households.slice(0, 3).map((h) => (
                <Link
                  key={h.id}
                  href={`/households/${h.id}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--muted)]"
                >
                  <div>
                    <span className="font-medium">{h.name}</span>
                    <span className="ml-2 text-xs text-[var(--muted-foreground)]">
                      ({h.memberCount} roommates)
                    </span>
                  </div>
                  <span className="font-semibold">
                    {formatCurrency(h.totalExpensePaise)}
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Financial Summary */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
        <Card className="col-span-2 lg:col-span-1">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs sm:text-sm text-[var(--muted-foreground)]">
              <span>Net Balance</span>
              <Wallet className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p
              className={`mt-1.5 text-xl sm:text-2xl font-bold ${
                (overview?.netBalancePaise ?? 0) > 0
                  ? "text-[#16A34A]"
                  : (overview?.netBalancePaise ?? 0) < 0
                  ? "text-[#DC2626]"
                  : ""
              }`}
            >
              {formatCurrency(overview?.netBalancePaise ?? 0)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs sm:text-sm text-[var(--muted-foreground)]">
              <span>Others Owe You</span>
              <TrendingUp className="h-4 w-4 text-[#16A34A]" />
            </div>
            <p className="mt-1.5 text-lg sm:text-2xl font-bold text-[#16A34A]">
              {formatCurrency(overview?.totalOwedToYouPaise ?? 0)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs sm:text-sm text-[var(--muted-foreground)]">
              <span>You Owe Others</span>
              <TrendingDown className="h-4 w-4 text-[#DC2626]" />
            </div>
            <p className="mt-1.5 text-lg sm:text-2xl font-bold text-[#DC2626]">
              {formatCurrency(overview?.totalYouOwePaise ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Recent Expenses */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Recent Activity</CardTitle>
          <Link
            href="/reports"
            className="text-xs font-medium text-[#2563EB] hover:underline"
          >
            Reports & Exports
          </Link>
        </CardHeader>
        <CardContent>
          {recentExpenses.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
              No recent expenses recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {recentExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium">{exp.title}</p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {exp.category} • {exp.groupName || "Direct Friend"} • Paid by{" "}
                      {exp.paidBy.map((p) => p.fullName).join(", ")} •{" "}
                      {new Date(exp.expenseDate).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <span className="font-semibold">
                    {formatCurrency(exp.totalAmountPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {userId && (
        <AddExpenseModal
          open={expenseModalOpen}
          onClose={() => setExpenseModalOpen(false)}
          onSuccess={loadData}
          currentUserId={userId}
          groups={[...plans, ...households]}
          friends={friends}
        />
      )}
    </div>
  );
}
