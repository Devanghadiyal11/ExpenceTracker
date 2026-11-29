"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { paiseToRupeesString } from "@/lib/utilities/money";

export interface SettlementPrefill {
  groupId?: string;
  fromUserId: string;
  fromUserName?: string;
  toUserId: string;
  toUserName?: string;
  amountPaise: number;
}

export function SettleUpModal({
  open,
  onClose,
  onSuccess,
  prefill,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  prefill: SettlementPrefill | null;
}) {
  const [amountStr, setAmountStr] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    "upi" | "cash" | "bank_transfer" | "other"
  >("upi");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && prefill) {
      void Promise.resolve().then(() => {
        setAmountStr(paiseToRupeesString(prefill.amountPaise));
        setReferenceNumber("");
        setNotes("");
      });
    }
  }, [open, prefill]);

  if (!prefill) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: prefill.groupId || null,
          fromUserId: prefill.fromUserId,
          toUserId: prefill.toUserId,
          amountRupees: amountStr,
          paymentMethod,
          status: "completed",
          paidAt,
          referenceNumber: referenceNumber.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to record settlement");
        return;
      }

      toast.success("Settlement recorded and balances updated!");
      onSuccess();
      onClose();
    } catch {
      toast.error("Network error while recording settlement");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Record Settlement Payment">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg bg-[var(--muted)] p-3.5 text-sm">
          <span className="font-semibold">{prefill.fromUserName || "Payer"}</span>{" "}
          pays{" "}
          <span className="font-semibold">{prefill.toUserName || "Receiver"}</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">
              Amount (₹) — Partial allowed
            </label>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Payment Method</label>
            <Select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(
                  e.target.value as "upi" | "cash" | "bank_transfer" | "other"
                )
              }
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1">Date</label>
            <Input
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Reference / UTR <span className="text-[var(--muted-foreground)]">(Optional)</span>
            </label>
            <Input
              placeholder="e.g. UPI Ref 123456"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Notes (Optional)</label>
          <Textarea
            placeholder="e.g. Partial settlement for Manali Trip"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-[60px]"
          />
        </div>

        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200 flex gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            A settlement record updates SplitMate balances only and is not proof of
            an actual bank or UPI transfer.
          </span>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="success" disabled={submitting}>
            {submitting ? "Recording..." : "Mark as Paid"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
