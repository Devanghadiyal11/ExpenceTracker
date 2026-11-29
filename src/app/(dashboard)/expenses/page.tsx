"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { formatCurrency } from "@/lib/utilities/money";
import {
  AddExpenseModal,
  type EditableExpense,
} from "@/components/expenses/AddExpenseModal";

interface ExpenseRow {
  id: string;
  groupId?: string;
  title: string;
  category: string;
  groupName?: string;
  totalAmountPaise: number;
  splitType: "equal" | "unequal" | "percentage" | "exact";
  expenseDate: string;
  notes?: string;
  createdBy: string;
  paidBy: { userId: string; fullName: string; amountPaise: number }[];
  participants: { userId: string; fullName: string; sharePaise: number; percentage?: number }[];
}

interface RecurringItem {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  category: string;
  amountPaise: number;
  frequency: string;
  nextDueDate: string;
  isActive: boolean;
  createdBy: string;
}

export default function ExpensesPage() {
  const [userId, setUserId] = useState("");
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [recurring, setRecurring] = useState<RecurringItem[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [friends, setFriends] = useState<{ userId: string; fullName: string }[]>([]);
  const [tab, setTab] = useState<"all" | "recurring">("all");
  const [filterCategory, setFilterCategory] = useState("");
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<EditableExpense | null>(null);

  // Recurring modal state
  const [recOpen, setRecOpen] = useState(false);
  const [recGroupId, setRecGroupId] = useState("");
  const [recTitle, setRecTitle] = useState("");
  const [recCategory, setRecCategory] = useState("Accommodation");
  const [recAmount, setRecAmount] = useState("");
  const [recFreq, setRecFreq] = useState<"weekly" | "monthly" | "yearly">("monthly");
  const [recStartDate, setRecStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  const loadData = useCallback(async () => {
    const [meRes, expRes, recRes, grpRes, frRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch(
        filterCategory
          ? `/api/expenses?category=${encodeURIComponent(filterCategory)}`
          : "/api/expenses"
      ),
      fetch("/api/recurring"),
      fetch("/api/groups"),
      fetch("/api/friends"),
    ]);

    if (meRes.ok) {
      const me = await meRes.json();
      setUserId(me.user.id);
    }
    if (expRes.ok) {
      const d = await expRes.json();
      setExpenses(d.expenses || []);
    }
    if (recRes.ok) {
      const r = await recRes.json();
      setRecurring(r.recurringExpenses || []);
    }
    if (grpRes.ok) {
      const g = await grpRes.json();
      const list = g.groups || [];
      setGroups(list);
      if (list.length > 0 && !recGroupId) setRecGroupId(list[0].id);
    }
    if (frRes.ok) {
      const f = await frRes.json();
      setFriends(f.friends || []);
    }
  }, [filterCategory, recGroupId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this expense?")) return;
    const res = await fetch(`/api/expenses/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Expense deleted");
      loadData();
    } else {
      const d = await res.json();
      toast.error(d.error || "Failed to delete");
    }
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recGroupId) {
      toast.error("Please create/select a group first");
      return;
    }
    // Fetch group members so we can split equally among active members
    const gRes = await fetch(`/api/groups/${recGroupId}`);
    const gData = await gRes.json();
    const activeMembers = (gData?.group?.members || []).filter(
      (m: { status: string }) => m.status === "active"
    );
    if (activeMembers.length === 0) {
      toast.error("No active members found in group");
      return;
    }

    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupId: recGroupId,
        title: recTitle,
        category: recCategory,
        amountRupees: recAmount,
        frequency: recFreq,
        startDate: recStartDate,
        splitType: "equal",
        paidBy: [{ userId, amountRupees: recAmount }],
        participants: activeMembers.map((m: { userId: string }) => ({
          userId: m.userId,
        })),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to create recurring expense");
      return;
    }
    toast.success("Recurring expense scheduled!");
    setRecOpen(false);
    setRecTitle("");
    setRecAmount("");
    loadData();
  };

  const toggleRecurring = async (id: string, isActive: boolean) => {
    const res = await fetch("/api/recurring", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isActive }),
    });
    if (res.ok) {
      toast.success(isActive ? "Resumed" : "Paused");
      loadData();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expenses</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Track group bills, direct friend expenses, and recurring monthly rent.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setRecOpen(true)}>
            <Repeat className="h-4 w-4" /> Add Recurring
          </Button>
          <Button onClick={() => setExpenseModalOpen(true)}>
            <Plus className="h-4 w-4" /> Add Expense
          </Button>
        </div>
      </div>

      {/* Tabs + Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-[var(--muted)] p-1">
          <button
            onClick={() => setTab("all")}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${
              tab === "all"
                ? "bg-[var(--card)] shadow-xs"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            All Expenses ({expenses.length})
          </button>
          <button
            onClick={() => setTab("recurring")}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${
              tab === "recurring"
                ? "bg-[var(--card)] shadow-xs"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            Recurring Bills ({recurring.length})
          </button>
        </div>

        {tab === "all" && (
          <Select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="w-48"
          >
            <option value="">All Categories</option>
            <option value="Accommodation">Accommodation</option>
            <option value="Transport">Transport</option>
            <option value="Petrol">Petrol</option>
            <option value="Food">Food</option>
            <option value="Groceries">Groceries</option>
            <option value="Electricity">Electricity</option>
            <option value="Water">Water</option>
            <option value="Internet">Internet</option>
            <option value="Shopping">Shopping</option>
            <option value="Entertainment">Entertainment</option>
            <option value="Medical">Medical</option>
          </Select>
        )}
      </div>

      {tab === "all" ? (
        <Card>
          <CardContent className="p-0">
            {expenses.length === 0 ? (
              <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                No expenses found.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{exp.title}</span>
                        <Badge variant="secondary">{exp.category}</Badge>
                        <Badge variant="default">
                          {exp.groupName || "Direct Friend"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        Paid by{" "}
                        {exp.paidBy
                          .map(
                            (p) => `${p.fullName} (${formatCurrency(p.amountPaise)})`
                          )
                          .join(", ")}{" "}
                        • Split ({exp.splitType}) among{" "}
                        {exp.participants.length} people •{" "}
                        {new Date(exp.expenseDate).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-base">
                        {formatCurrency(exp.totalAmountPaise)}
                      </span>
                      {exp.createdBy === userId && (
                        <>
                          <button
                            onClick={() => {
                              setEditingExpense({
                                id: exp.id,
                                groupId: exp.groupId,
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
                          <button
                            onClick={() => handleDelete(exp.id)}
                            className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                            title="Delete expense (creator only)"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Scheduled Recurring Bills</CardTitle>
          </CardHeader>
          <CardContent>
            {recurring.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No recurring expenses configured yet.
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
                        {r.groupName} • {r.frequency} • Next due:{" "}
                        {new Date(r.nextDueDate).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">
                        {formatCurrency(r.amountPaise)}
                      </span>
                      <Button
                        size="sm"
                        variant={r.isActive ? "outline" : "success"}
                        onClick={() => toggleRecurring(r.id, !r.isActive)}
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
                              loadData();
                            }
                          }}
                          className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                          title="Delete recurring bill (creator only)"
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

      {userId && (
        <AddExpenseModal
          open={expenseModalOpen}
          onClose={() => {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
          onSuccess={loadData}
          currentUserId={userId}
          groups={groups}
          friends={friends}
          editingExpense={editingExpense}
        />
      )}

      <Modal
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title="Schedule Recurring Expense"
      >
        <form onSubmit={handleCreateRecurring} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Group *</label>
            <Select
              value={recGroupId}
              onChange={(e) => setRecGroupId(e.target.value)}
              required
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Title *</label>
              <Input
                placeholder="e.g. Monthly Room Rent"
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
                <option value="Accommodation">Rent / Accommodation</option>
                <option value="Electricity">Electricity</option>
                <option value="Water">Water</option>
                <option value="Internet">Wi-Fi / Internet</option>
                <option value="Other">Maintenance / Other</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Frequency</label>
              <Select
                value={recFreq}
                onChange={(e) =>
                  setRecFreq(e.target.value as "weekly" | "monthly" | "yearly")
                }
              >
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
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
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRecOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save Schedule</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
