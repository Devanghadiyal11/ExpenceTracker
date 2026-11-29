"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Home,
  MapPin,
  Plus,
  Receipt,
  ShoppingCart,
  X,
  Zap,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";

interface HouseholdItem {
  id: string;
  name: string;
  description?: string;
  address?: string;
  monthlyStartDay?: number;
  defaultRentPaise?: number;
  myRole: string;
  memberCount: number;
  totalExpensePaise: number;
  expenseCount: number;
}

interface FriendOption {
  userId: string;
  friendId: string;
  fullName: string;
}

interface InvitationItem {
  groupId: string;
  moduleType: "TEMPORARY" | "MONTHLY";
  name: string;
  location?: string;
  invitedByName: string;
}

interface MonthlyExpenseSummaryItem {
  id: string;
  groupId?: string;
  category: string;
  totalAmountPaise: number;
  billStatus?: string;
  billPaidAmountPaise?: number;
}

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

export default function HouseholdsPage() {
  const [households, setHouseholds] = useState<HouseholdItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [monthExpenses, setMonthExpenses] = useState<MonthlyExpenseSummaryItem[]>([]);
  const [prevMonthTotalPaise, setPrevMonthTotalPaise] = useState(0);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [monthlyStartDay, setMonthlyStartDay] = useState("1");
  const [defaultRentRupees, setDefaultRentRupees] = useState("");
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [friendIdInput, setFriendIdInput] = useState("");
  const [inviteFriendIds, setInviteFriendIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadHouseholds = useCallback(async () => {
    try {
      const prevYm = shiftMonth(selectedMonth, -1);
      const [gRes, invRes, fRes, curExpRes, prevExpRes] = await Promise.all([
        fetch("/api/groups?moduleType=MONTHLY"),
        fetch("/api/groups/invitations"),
        fetch("/api/friends"),
        fetch(`/api/expenses?month=${selectedMonth}`),
        fetch(`/api/expenses?month=${prevYm}`),
      ]);
      let monthlyIds = new Set<string>();
      if (gRes.ok) {
        const d = await gRes.json();
        const list: HouseholdItem[] = d.groups || [];
        setHouseholds(list);
        monthlyIds = new Set(list.map((h) => h.id));
      }
      if (invRes.ok) {
        const inv = await invRes.json();
        setInvitations(
          (inv.invitations || []).filter(
            (i: InvitationItem) => i.moduleType === "MONTHLY"
          )
        );
      }
      if (fRes.ok) {
        const f = await fRes.json();
        setFriends(f.friends || []);
      }
      if (curExpRes.ok) {
        const cur = await curExpRes.json();
        const list: MonthlyExpenseSummaryItem[] = (cur.expenses || []).filter(
          (e: MonthlyExpenseSummaryItem) => e.groupId && monthlyIds.has(e.groupId)
        );
        setMonthExpenses(list);
      }
      if (prevExpRes.ok) {
        const prev = await prevExpRes.json();
        const prevList: MonthlyExpenseSummaryItem[] = (prev.expenses || []).filter(
          (e: MonthlyExpenseSummaryItem) => e.groupId && monthlyIds.has(e.groupId)
        );
        setPrevMonthTotalPaise(
          prevList.reduce((s, e) => s + e.totalAmountPaise, 0)
        );
      }
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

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
        action === "accept" ? "Joined household!" : "Invitation declined"
      );
      loadHouseholds();
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => loadHouseholds());
  }, [loadHouseholds]);

  const addFriendIdChip = () => {
    const cleaned = friendIdInput.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      toast.error("Enter a valid 6-digit Friend ID");
      return;
    }
    if (!inviteFriendIds.includes(cleaned)) {
      setInviteFriendIds((prev) => [...prev, cleaned]);
    }
    setFriendIdInput("");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const finalInviteIds = [...inviteFriendIds];
      const pendingInput = friendIdInput.trim();
      if (/^\d{6}$/.test(pendingInput) && !finalInviteIds.includes(pendingInput)) {
        finalInviteIds.push(pendingInput);
      }

      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleType: "MONTHLY",
          name,
          address,
          description,
          groupType: "rent",
          monthlyStartDay: Number(monthlyStartDay) || 1,
          defaultRentRupees: defaultRentRupees || undefined,
          currency: "INR",
          memberIds: selectedFriends,
          inviteFriendIds: finalInviteIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create household");
        return;
      }
      toast.success(`Household "${name}" created! Roommate invitations sent.`);
      setName("");
      setAddress("");
      setDescription("");
      setDefaultRentRupees("");
      setFriendIdInput("");
      setSelectedFriends([]);
      setInviteFriendIds([]);
      setModalOpen(false);
      loadHouseholds();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Rent & Monthly Expenses
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Monthly household dashboard for room rent, utilities, groceries, recurring bills, and security deposits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] p-1">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="rounded p-1.5 hover:bg-[var(--muted)]"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-semibold min-w-[110px] text-center">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="rounded p-1.5 hover:bg-[var(--muted)]"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <Button variant="success" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" /> Create Household
          </Button>
        </div>
      </div>

      {/* Monthly Household Dashboard Summary */}
      {(() => {
        const monthTotalPaise = monthExpenses.reduce(
          (s, e) => s + e.totalAmountPaise,
          0
        );
        const rentPaise = monthExpenses
          .filter((e) => /rent|accommodation/i.test(e.category))
          .reduce((s, e) => s + e.totalAmountPaise, 0);
        const utilityPaise = monthExpenses
          .filter((e) =>
            /electric|water|wi-?fi|internet|gas|maintenance|cleaning/i.test(
              e.category
            )
          )
          .reduce((s, e) => s + e.totalAmountPaise, 0);
        const groceryPaise = monthExpenses
          .filter((e) => /grocer|household|food|supplies/i.test(e.category))
          .reduce((s, e) => s + e.totalAmountPaise, 0);
        const pendingBills = monthExpenses.filter(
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

        return (
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            <Card className="col-span-2 lg:col-span-1 border-l-4 border-l-[#2563EB]">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Month Total</span>
                  <Receipt className="h-3.5 w-3.5 text-[#2563EB]" />
                </div>
                <p className="mt-1.5 text-xl font-bold">
                  {formatCurrency(monthTotalPaise)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  Prev month: {formatCurrency(prevMonthTotalPaise)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Monthly Rent</span>
                  <Home className="h-3.5 w-3.5 text-[#16A34A]" />
                </div>
                <p className="mt-1.5 text-xl font-bold">
                  {formatCurrency(rentPaise)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  Room & flat rent
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Utility Bills</span>
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <p className="mt-1.5 text-xl font-bold">
                  {formatCurrency(utilityPaise)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  Electricity, Wi-Fi, Water
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Groceries</span>
                  <ShoppingCart className="h-3.5 w-3.5 text-[#2563EB]" />
                </div>
                <p className="mt-1.5 text-xl font-bold">
                  {formatCurrency(groceryPaise)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  Food & supplies
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Pending Bills</span>
                  <AlertCircle className="h-3.5 w-3.5 text-[#DC2626]" />
                </div>
                <p
                  className={`mt-1.5 text-xl font-bold ${
                    pendingPaise > 0 ? "text-[#DC2626]" : "text-[#16A34A]"
                  }`}
                >
                  {formatCurrency(pendingPaise)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  {pendingBills.length} bill{pendingBills.length === 1 ? "" : "s"} due
                </p>
              </CardContent>
            </Card>
          </div>
        );
      })()}

      {invitations.length > 0 && (
        <Card className="border-green-200 dark:border-green-800">
          <CardContent className="p-4 space-y-2.5">
            <h2 className="text-sm font-semibold">
              Pending Household Invitations ({invitations.length})
            </h2>
            {invitations.map((inv) => (
              <div
                key={inv.groupId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--muted)] p-3 text-sm"
              >
                <div>
                  <p className="font-semibold">{inv.name}</p>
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

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : households.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Home className="mx-auto h-10 w-10 text-[#16A34A] mb-3" />
            <h3 className="font-semibold text-lg">No Monthly Households Yet</h3>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 mb-4">
              Create a household like &quot;Our Room – Rajkot&quot; and invite roommates using their 6-digit Friend ID.
            </p>
            <Button variant="success" onClick={() => setModalOpen(true)}>
              Create Your First Household
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {households.map((h) => (
            <Link key={h.id} href={`/households/${h.id}`}>
              <Card className="h-full hover:border-[#16A34A] transition-colors">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-base">{h.name}</h3>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {h.memberCount} roommates • Cycle day {h.monthlyStartDay || 1}
                      </p>
                    </div>
                    <Badge variant="success">{h.myRole}</Badge>
                  </div>

                  {h.address && (
                    <p className="text-xs text-[var(--muted-foreground)] flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {h.address}
                    </p>
                  )}

                  {h.defaultRentPaise ? (
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Monthly Rent: {formatCurrency(h.defaultRentPaise)}
                    </p>
                  ) : null}

                  <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-sm">
                    <span className="text-[var(--muted-foreground)]">
                      {h.expenseCount} bills
                    </span>
                    <span className="font-semibold">
                      {formatCurrency(h.totalExpensePaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Monthly Household"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">
                Household Name *
              </label>
              <Input
                placeholder="e.g. Our Room – Rajkot"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Address (Optional)
              </label>
              <Input
                placeholder="e.g. Flat 302, Kalawad Road"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">
                Monthly Start Day (1–28)
              </label>
              <Input
                type="number"
                min="1"
                max="28"
                value={monthlyStartDay}
                onChange={(e) => setMonthlyStartDay(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Monthly Rent Amount (₹, Optional)
              </label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 8000"
                value={defaultRentRupees}
                onChange={(e) => setDefaultRentRupees(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Description</label>
            <Textarea
              placeholder="Flatmate rules or notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-[60px]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Invite Roommates by 6-Digit Friend ID
            </label>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. 482910"
                maxLength={6}
                value={friendIdInput}
                onChange={(e) => setFriendIdInput(e.target.value)}
              />
              <Button type="button" variant="outline" onClick={addFriendIdChip}>
                Add ID
              </Button>
            </div>
            {inviteFriendIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {inviteFriendIds.map((fid) => (
                  <Badge key={fid} className="font-mono">
                    ID: {fid}
                    <button
                      type="button"
                      className="ml-1.5"
                      onClick={() =>
                        setInviteFriendIds((prev) => prev.filter((x) => x !== fid))
                      }
                    >
                      ×
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {friends.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-1">
                Or Invite from Friends List
              </label>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--border)] p-2 space-y-1">
                {friends.map((f) => (
                  <label
                    key={f.userId}
                    className="flex items-center gap-2 text-sm px-2 py-1 rounded hover:bg-[var(--muted)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFriends.includes(f.userId)}
                      onChange={() =>
                        setSelectedFriends((prev) =>
                          prev.includes(f.userId)
                            ? prev.filter((x) => x !== f.userId)
                            : [...prev, f.userId]
                        )
                      }
                    />
                    <span>{f.fullName}</span>
                    <span className="text-xs font-mono text-[var(--muted-foreground)]">
                      ({f.friendId})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="success" disabled={submitting}>
              {submitting ? "Creating..." : "Create Household"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
