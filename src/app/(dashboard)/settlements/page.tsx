"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Check, Trash2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utilities/money";
import {
  SettleUpModal,
  type SettlementPrefill,
} from "@/components/settlements/SettleUpModal";

interface PendingInstruction {
  groupId?: string;
  groupName?: string;
  fromUserId: string;
  fromUserName?: string;
  toUserId: string;
  toUserName?: string;
  amountPaise: number;
}

interface SettlementHistoryItem {
  id: string;
  groupName?: string;
  fromUserName: string;
  toUserName: string;
  amountPaise: number;
  paymentMethod: string;
  status: string;
  paidAt: string;
  referenceNumber?: string;
  notes?: string;
  createdBy: string;
}

export default function SettlementsPage() {
  const [userId, setUserId] = useState("");
  const [instructions, setInstructions] = useState<PendingInstruction[]>([]);
  const [history, setHistory] = useState<SettlementHistoryItem[]>([]);
  const [settlePrefill, setSettlePrefill] = useState<SettlementPrefill | null>(null);

  const loadData = useCallback(async () => {
    const [meRes, balRes, setRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/balances"),
      fetch("/api/settlements"),
    ]);
    if (meRes.ok) {
      const me = await meRes.json();
      setUserId(me.user.id);
    }

    if (balRes.ok) {
      const b = await balRes.json();
      const groupInsts: PendingInstruction[] = (b.groupSummaries || []).flatMap(
        (g: {
          groupId: string;
          groupName: string;
          instructions: PendingInstruction[];
        }) =>
          g.instructions.map((inst) => ({
            ...inst,
            groupId: g.groupId,
            groupName: g.groupName,
          }))
      );
      setInstructions(groupInsts);
    }

    if (setRes.ok) {
      const s = await setRes.json();
      setHistory(s.settlements || []);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  const updateStatus = async (id: string, status: "completed" | "cancelled") => {
    const res = await fetch(`/api/settlements/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success(`Settlement ${status}`);
      loadData();
    } else {
      const d = await res.json();
      toast.error(d.error || "Update failed");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settlements</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Record full or partial payments and review permanent settlement history.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pending Payment Instructions ({instructions.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {instructions.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
              All group balances are settled!
            </p>
          ) : (
            <div className="space-y-3">
              {instructions.map((inst, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-4"
                >
                  <div>
                    <p className="font-medium text-sm">
                      <span className="font-semibold">{inst.fromUserName}</span>{" "}
                      <ArrowRight className="inline h-3.5 w-3.5 mx-1" />{" "}
                      <span className="font-semibold">{inst.toUserName}</span>
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {inst.groupName || "Direct"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-base">
                      {formatCurrency(inst.amountPaise)}
                    </span>
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => setSettlePrefill(inst)}
                    >
                      Mark as Paid / Partial
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Settlement History ({history.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
              No settlements recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {history.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {s.fromUserName} → {s.toUserName}{" "}
                      <span className="text-xs text-[var(--muted-foreground)]">
                        ({s.groupName || "Direct"})
                      </span>
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {s.paymentMethod.toUpperCase()} •{" "}
                      {new Date(s.paidAt).toLocaleDateString("en-IN")}
                      {s.referenceNumber ? ` • Ref: ${s.referenceNumber}` : ""}
                      {s.notes ? ` • ${s.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">
                      {formatCurrency(s.amountPaise)}
                    </span>
                    <Badge
                      variant={
                        s.status === "completed"
                          ? "success"
                          : s.status === "cancelled"
                          ? "danger"
                          : "warning"
                      }
                    >
                      {s.status}
                    </Badge>
                    {s.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => updateStatus(s.id, "completed")}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateStatus(s.id, "cancelled")}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    {s.createdBy === userId && (
                      <button
                        onClick={async () => {
                          if (!confirm("Delete this settlement?")) return;
                          const res = await fetch(`/api/settlements/${s.id}`, {
                            method: "DELETE",
                          });
                          if (res.ok) {
                            toast.success("Settlement deleted");
                            loadData();
                          } else {
                            const d = await res.json();
                            toast.error(d.error || "Delete failed");
                          }
                        }}
                        className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                        title="Delete settlement (creator only)"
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

      <SettleUpModal
        open={Boolean(settlePrefill)}
        onClose={() => setSettlePrefill(null)}
        onSuccess={loadData}
        prefill={settlePrefill}
      />
    </div>
  );
}
