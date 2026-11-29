"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { formatCurrency, rupeesToPaise } from "@/lib/utilities/money";
import type { SplitType } from "@/types";

export interface MemberOption {
  userId: string;
  fullName: string;
}

export interface GroupOption {
  id: string;
  name: string;
  members?: MemberOption[];
}

const CATEGORIES = [
  "Accommodation",
  "Transport",
  "Petrol",
  "Food",
  "Groceries",
  "Electricity",
  "Water",
  "Internet",
  "Shopping",
  "Entertainment",
  "Medical",
  "Other",
];

export interface EditableExpense {
  id: string;
  groupId?: string;
  title: string;
  category: string;
  totalAmountPaise: number;
  splitType: SplitType;
  expenseDate: string;
  notes?: string;
  paidBy: { userId: string; amountPaise: number }[];
  participants: { userId: string; sharePaise: number; percentage?: number }[];
}

export function AddExpenseModal({
  open,
  onClose,
  onSuccess,
  currentUserId,
  groups = [],
  friends = [],
  defaultGroupId,
  defaultFriendId,
  editingExpense,
  defaultIsBill,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  currentUserId: string;
  groups?: GroupOption[];
  friends?: MemberOption[];
  defaultGroupId?: string;
  defaultFriendId?: string;
  editingExpense?: EditableExpense | null;
  defaultIsBill?: boolean;
}) {
  const [mode, setMode] = useState<"group" | "friend">(
    defaultGroupId ? "group" : defaultFriendId ? "friend" : groups.length > 0 ? "group" : "friend"
  );
  const [groupId, setGroupId] = useState(defaultGroupId || groups[0]?.id || "");
  const [friendId, setFriendId] = useState(defaultFriendId || friends[0]?.userId || "");
  const [groupMembers, setGroupMembers] = useState<MemberOption[]>([]);

  const [title, setTitle] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [category, setCategory] = useState("Food");
  const [customCategory, setCustomCategory] = useState("");
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [dueDate, setDueDate] = useState("");
  const [billStatus, setBillStatus] = useState<"" | "pending" | "partially_paid" | "paid" | "overdue">("");
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [notes, setNotes] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");

  const [payers, setPayers] = useState<{ userId: string; amount: string }[]>([
    { userId: currentUserId, amount: "" },
  ]);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [participantValues, setParticipantValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Prefill when editingExpense changes, or reset when opening for a new expense
  useEffect(() => {
    if (!open) return;
    void Promise.resolve().then(() => {
      if (!editingExpense) {
        setTitle("");
        setAmountStr("");
        setCategory("Food");
        setCustomCategory("");
        setExpenseDate(new Date().toISOString().slice(0, 10));
        setDueDate("");
        setBillStatus(defaultIsBill ? "pending" : "");
        setSplitType("equal");
        setNotes("");
        setAttachmentUrl("");
        setPayers([{ userId: currentUserId, amount: "" }]);
        setParticipantValues({});
        return;
      }
      setTitle(editingExpense.title);
      setAmountStr((editingExpense.totalAmountPaise / 100).toFixed(2));
      setCategory(CATEGORIES.includes(editingExpense.category) ? editingExpense.category : "Other");
      if (!CATEGORIES.includes(editingExpense.category)) {
        setCustomCategory(editingExpense.category);
      }
      setExpenseDate(editingExpense.expenseDate.slice(0, 10));
      setSplitType(editingExpense.splitType);
      setNotes(editingExpense.notes || "");
      setPayers(
        editingExpense.paidBy.map((p) => ({
          userId: p.userId,
          amount: (p.amountPaise / 100).toFixed(2),
        }))
      );
      setSelectedParticipants(editingExpense.participants.map((p) => p.userId));
      const vals: Record<string, string> = {};
      for (const p of editingExpense.participants) {
        vals[p.userId] =
          editingExpense.splitType === "percentage"
            ? String(p.percentage ?? 0)
            : (p.sharePaise / 100).toFixed(2);
      }
      setParticipantValues(vals);
    });
  }, [open, editingExpense, currentUserId, defaultIsBill]);

  // Load group members when groupId changes
  useEffect(() => {
    if (!open || mode !== "group" || !groupId) return;
    const preset = groups.find((g) => g.id === groupId)?.members;
    if (preset && preset.length > 0) {
      void Promise.resolve().then(() => {
        setGroupMembers(preset);
        setSelectedParticipants(preset.map((m) => m.userId));
      });
      return;
    }
    fetch(`/api/groups/${groupId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.group?.members) {
          const active = data.group.members.filter(
            (m: { status: string }) => m.status === "active"
          );
          setGroupMembers(active);
          setSelectedParticipants(active.map((m: MemberOption) => m.userId));
        }
      })
      .catch(() => {});
  }, [open, mode, groupId, groups]);

  useEffect(() => {
    if (open && mode === "friend" && friendId) {
      void Promise.resolve().then(() => {
        setSelectedParticipants([currentUserId, friendId]);
      });
    }
  }, [open, mode, friendId, currentUserId]);

  const availableMembers: MemberOption[] =
    mode === "group"
      ? groupMembers
      : [
          { userId: currentUserId, fullName: "You" },
          ...friends.filter((f) => f.userId === friendId),
        ];

  const handleAmountChange = (val: string) => {
    setAmountStr(val);
    if (payers.length === 1) {
      setPayers([{ userId: payers[0].userId, amount: val }]);
    }
  };

  const toggleParticipant = (uid: string) => {
    setSelectedParticipants((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter an expense title");
      return;
    }
    if (selectedParticipants.length === 0) {
      toast.error("Select at least one participant");
      return;
    }

    const finalCategory =
      category === "Other" && customCategory.trim()
        ? customCategory.trim()
        : category;

    setSubmitting(true);
    try {
      const payload = {
        groupId: mode === "group" ? groupId : null,
        title: title.trim(),
        category: finalCategory,
        totalAmountRupees: amountStr,
        expenseDate,
        dueDate: dueDate || undefined,
        billStatus: billStatus || undefined,
        notes: notes.trim() || undefined,
        attachmentUrl: attachmentUrl.trim() || undefined,
        splitType,
        paidBy: payers.map((p) => ({
          userId: p.userId,
          amountRupees: p.amount || amountStr,
        })),
        participants: selectedParticipants.map((uid) => {
          const val = participantValues[uid] || "0";
          if (splitType === "percentage") {
            return { userId: uid, percentage: Number(val) };
          }
          if (splitType === "unequal" || splitType === "exact") {
            return { userId: uid, shareRupees: val };
          }
          return { userId: uid };
        }),
      };

      const url = editingExpense
        ? `/api/expenses/${editingExpense.id}`
        : "/api/expenses";
      const res = await fetch(url, {
        method: editingExpense ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save expense");
        return;
      }

      toast.success(
        editingExpense
          ? "Expense updated and balances recalculated!"
          : "Expense added and balances updated!"
      );
      setTitle("");
      setAmountStr("");
      setNotes("");
      setAttachmentUrl("");
      onSuccess();
      onClose();
    } catch {
      toast.error("Network error while saving expense");
    } finally {
      setSubmitting(false);
    }
  };

  let totalPaisePreview = 0;
  try {
    if (amountStr) totalPaisePreview = rupeesToPaise(amountStr);
  } catch {
    totalPaisePreview = 0;
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingExpense ? "Edit Expense" : "Add New Expense"}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--muted)] p-1">
          <button
            type="button"
            onClick={() => setMode("group")}
            className={`rounded-md py-1.5 text-sm font-medium transition ${
              mode === "group"
                ? "bg-[var(--card)] shadow-xs text-[var(--foreground)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            Group Expense
          </button>
          <button
            type="button"
            onClick={() => setMode("friend")}
            className={`rounded-md py-1.5 text-sm font-medium transition ${
              mode === "friend"
                ? "bg-[var(--card)] shadow-xs text-[var(--foreground)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            Direct Friend Expense
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {mode === "group" ? (
            <div>
              <label className="block text-sm font-medium mb-1">Group *</label>
              <Select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                required
              >
                <option value="">Select a group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium mb-1">Friend *</label>
              <Select
                value={friendId}
                onChange={(e) => setFriendId(e.target.value)}
                required
              >
                <option value="">Select a friend</option>
                {friends.map((f) => (
                  <option key={f.userId} value={f.userId}>
                    {f.fullName}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">Date *</label>
            <Input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">Expense Title *</label>
            <Input
              placeholder="e.g. Hotel Stay, Electricity Bill"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Total Amount (₹) *</label>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="e.g. 2000"
              value={amountStr}
              onChange={(e) => handleAmountChange(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">Category *</label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          {category === "Other" ? (
            <div>
              <label className="block text-sm font-medium mb-1">Custom Category</label>
              <Input
                placeholder="e.g. Maintenance"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-sm font-medium mb-1">Due Date</label>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Bill Status</label>
                <Select
                  value={billStatus}
                  onChange={(e) =>
                    setBillStatus(
                      e.target.value as "" | "pending" | "partially_paid" | "paid" | "overdue"
                    )
                  }
                >
                  <option value="">Regular Expense</option>
                  <option value="pending">Pending Bill</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue</option>
                </Select>
              </div>
            </div>
          )}
        </div>

        {/* Paid By Section (Multiple Payers Supported) */}
        <div className="rounded-lg border border-[var(--border)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Paid By</span>
            <button
              type="button"
              onClick={() =>
                setPayers((prev) => [
                  ...prev,
                  { userId: availableMembers[0]?.userId || currentUserId, amount: "" },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Add multiple payers
            </button>
          </div>

          {payers.map((payer, idx) => (
            <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <Select
                value={payer.userId}
                onChange={(e) => {
                  const next = [...payers];
                  next[idx].userId = e.target.value;
                  setPayers(next);
                }}
                className="flex-1 min-w-[140px]"
              >
                {availableMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </Select>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="Amount (₹)"
                value={payer.amount}
                onChange={(e) => {
                  const next = [...payers];
                  next[idx].amount = e.target.value;
                  setPayers(next);
                }}
                className="w-28 sm:w-36"
              />
              {payers.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPayers(payers.filter((_, i) => i !== idx))}
                  className="p-2 text-[#DC2626] hover:bg-red-50 rounded-md"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Split Method & Participants */}
        <div className="rounded-lg border border-[var(--border)] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Split Between</span>
            <Select
              value={splitType}
              onChange={(e) => setSplitType(e.target.value as SplitType)}
              className="w-44 h-8 text-xs"
            >
              <option value="equal">Equal Split</option>
              <option value="unequal">Unequal Split (₹)</option>
              <option value="percentage">Percentage Split (%)</option>
              <option value="exact">Exact Amount (₹)</option>
            </Select>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            {availableMembers.map((m) => {
              const checked = selectedParticipants.includes(m.userId);
              const equalPreview =
                checked && splitType === "equal" && selectedParticipants.length > 0
                  ? Math.floor(totalPaisePreview / selectedParticipants.length)
                  : 0;
              return (
                <div
                  key={m.userId}
                  className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-[var(--muted)]"
                >
                  <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.userId)}
                    />
                    <span>{m.fullName}</span>
                  </label>
                  {checked && splitType === "equal" && (
                    <span className="text-xs font-medium text-[var(--muted-foreground)]">
                      {formatCurrency(equalPreview)}
                    </span>
                  )}
                  {checked && splitType !== "equal" && (
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      placeholder={splitType === "percentage" ? "%" : "₹"}
                      value={participantValues[m.userId] || ""}
                      onChange={(e) =>
                        setParticipantValues((prev) => ({
                          ...prev,
                          [m.userId]: e.target.value,
                        }))
                      }
                      className="w-28 min-h-[40px] text-sm"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">
              Notes <span className="text-[var(--muted-foreground)]">(Optional)</span>
            </label>
            <Textarea
              placeholder="Any extra details..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[60px]"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Bill Receipt URL{" "}
              <span className="text-[var(--muted-foreground)]">(Optional)</span>
            </label>
            <Input
              type="url"
              placeholder="https://..."
              value={attachmentUrl}
              onChange={(e) => setAttachmentUrl(e.target.value)}
            />
          </div>
        </div>

        <div className="sticky bottom-0 bg-[var(--card)] pt-3 pb-1 border-t border-[var(--border)] flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} className="flex-1 sm:flex-none">
            Cancel
          </Button>
          <Button type="submit" disabled={submitting} className="flex-1 sm:flex-none">
            {submitting ? "Saving..." : "Save Expense"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
