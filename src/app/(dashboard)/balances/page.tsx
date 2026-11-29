"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";

interface BalanceOverview {
  totalPaidPaise: number;
  totalSharePaise: number;
  totalOwedToYouPaise: number;
  totalYouOwePaise: number;
  netBalancePaise: number;
  groupSummaries: {
    groupId: string;
    groupName: string;
    totalExpensePaise: number;
    myNetBalancePaise: number;
    instructions: {
      fromUserName?: string;
      toUserName?: string;
      amountPaise: number;
    }[];
  }[];
  directFriendBalances: {
    friendId: string;
    friendName: string;
    netBalancePaise: number;
  }[];
}

export default function BalancesPage() {
  const [data, setData] = useState<BalanceOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/balances");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <Skeleton className="h-72" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Balances</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Net balance = Total Paid − Total Share + Settlements Paid − Settlements Received
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-[var(--muted-foreground)]">Total Others Owe You</p>
            <p className="mt-2 text-2xl font-bold text-[#16A34A]">
              {formatCurrency(data?.totalOwedToYouPaise ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-[var(--muted-foreground)]">Total You Owe</p>
            <p className="mt-2 text-2xl font-bold text-[#DC2626]">
              {formatCurrency(data?.totalYouOwePaise ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-[var(--muted-foreground)]">Net Balance</p>
            <p
              className={`mt-2 text-2xl font-bold ${
                (data?.netBalancePaise ?? 0) > 0
                  ? "text-[#16A34A]"
                  : (data?.netBalancePaise ?? 0) < 0
                  ? "text-[#DC2626]"
                  : ""
              }`}
            >
              {formatCurrency(data?.netBalancePaise ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Group-wise Balances</CardTitle>
          </CardHeader>
          <CardContent>
            {!data || data.groupSummaries.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                No groups yet.
              </p>
            ) : (
              <div className="space-y-3">
                {data.groupSummaries.map((g) => (
                  <div
                    key={g.groupId}
                    className="rounded-lg border border-[var(--border)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <Link
                        href={`/groups/${g.groupId}`}
                        className="font-semibold hover:text-[#2563EB]"
                      >
                        {g.groupName}
                      </Link>
                      <Badge
                        variant={
                          g.myNetBalancePaise > 0
                            ? "success"
                            : g.myNetBalancePaise < 0
                            ? "danger"
                            : "secondary"
                        }
                      >
                        {g.myNetBalancePaise > 0
                          ? `You receive ${formatCurrency(g.myNetBalancePaise)}`
                          : g.myNetBalancePaise < 0
                          ? `You owe ${formatCurrency(-g.myNetBalancePaise)}`
                          : "Settled"}
                      </Badge>
                    </div>
                    {g.instructions.length > 0 && (
                      <div className="text-xs text-[var(--muted-foreground)] space-y-1 pt-1 border-t border-[var(--border)]">
                        {g.instructions.map((inst, i) => (
                          <div key={i} className="flex items-center justify-between">
                            <span>
                              {inst.fromUserName}{" "}
                              <ArrowRight className="inline h-3 w-3" />{" "}
                              {inst.toUserName}
                            </span>
                            <span className="font-medium text-[var(--foreground)]">
                              {formatCurrency(inst.amountPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Direct Friend Balances</CardTitle>
            <Link href="/friends">
              <Button size="sm" variant="outline">
                Open Friends
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {!data || data.directFriendBalances.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                No direct friend balances yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {data.directFriendBalances.map((f) => (
                  <div
                    key={f.friendId}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <span className="font-medium">{f.friendName}</span>
                    <Badge
                      variant={
                        f.netBalancePaise > 0
                          ? "success"
                          : f.netBalancePaise < 0
                          ? "danger"
                          : "secondary"
                      }
                    >
                      {f.netBalancePaise > 0
                        ? `Owes you ${formatCurrency(f.netBalancePaise)}`
                        : f.netBalancePaise < 0
                        ? `You owe ${formatCurrency(-f.netBalancePaise)}`
                        : "Settled"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
