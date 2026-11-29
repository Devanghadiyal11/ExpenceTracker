"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const Bar = dynamic(() => import("react-chartjs-2").then((m) => m.Bar), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

interface Recommendation {
  id: string;
  category: string;
  title: string;
  explanation: string;
  supportingFigures: string[];
  whyGenerated: string;
  suggestedAction: string;
  potentialImpactPaise?: number;
  priority: "high" | "medium" | "low";
  status: string;
  source: "rule" | "ai";
  generatedAt: string;
}

interface InsightsResponse {
  snapshot: {
    healthScore: number;
    healthBreakdown: {
      savingsScore: number;
      budgetScore: number;
      rentBurdenScore: number;
      timelinessScore: number;
    };
    predictions: {
      insufficientHistory: boolean;
      estimatedNextMonthExpensePaise: number;
      upcomingRecurringPaise: number;
      estimatedRemainingAfterCommitmentsPaise: number;
      message: string;
    };
    isAiEnhanced: boolean;
    generatedAt: string;
  };
  summary: {
    receivedIncomePaise: number;
    totalOutflowPaise: number;
    savingsEstimatePaise: number;
    savingsRatePercent: number | null;
    expenseToIncomeRatioPercent: number | null;
    trend6Months: {
      month: string;
      receivedIncomePaise: number;
      totalOutflowPaise: number;
    }[];
  };
  recommendations: Recommendation[];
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

export default function SmartInsightsPage() {
  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadInsights = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      try {
        const res = await fetch(
          `/api/insights?month=${selectedMonth}${force ? "&refresh=true" : ""}`
        );
        if (res.ok) {
          setData(await res.json());
        } else {
          toast.error("Failed to load financial insights");
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedMonth]
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadInsights(false));
  }, [loadInsights]);

  const updateStatus = async (
    id: string,
    status: "viewed" | "applied" | "dismissed"
  ) => {
    const res = await fetch("/api/insights", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      toast.success(`Recommendation marked ${status}`);
      loadInsights(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const snap = data?.snapshot;
  const sum = data?.summary;
  const recs = data?.recommendations || [];

  const trendData = {
    labels: sum?.trend6Months.map((t) => t.month) || [],
    datasets: [
      {
        label: "Received Income (₹)",
        data: sum?.trend6Months.map((t) => t.receivedIncomePaise / 100) || [],
        backgroundColor: "#16A34A",
        borderRadius: 6,
      },
      {
        label: "Total Expenses (₹)",
        data: sum?.trend6Months.map((t) => t.totalOutflowPaise / 100) || [],
        backgroundColor: "#2563EB",
        borderRadius: 6,
      },
    ],
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-[#2563EB]" /> Smart Insights
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Automated analysis & actionable recommendations from your recorded finances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] p-1">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="rounded p-1.5 hover:bg-[var(--muted)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-semibold min-w-[115px] text-center">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="rounded p-1.5 hover:bg-[var(--muted)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => loadInsights(true)}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />{" "}
            Refresh
          </Button>
        </div>
      </div>

      {/* Financial Health Overview */}
      {snap && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="border-l-4 border-l-[#2563EB]">
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">
                  Financial Health Indicator
                </span>
                <Badge variant={snap.isAiEnhanced ? "default" : "secondary"}>
                  {snap.isAiEnhanced ? "AI Enhanced" : "Rule Engine"}
                </Badge>
              </div>
              <p className="text-3xl font-bold text-[#2563EB]">
                {snap.healthScore} <span className="text-sm font-normal">/ 100</span>
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[var(--muted-foreground)] pt-1 border-t border-[var(--border)]">
                <span>Savings: {snap.healthBreakdown.savingsScore}/35</span>
                <span>Budgets: {snap.healthBreakdown.budgetScore}/25</span>
                <span>Rent Ratio: {snap.healthBreakdown.rentBurdenScore}/25</span>
                <span>Bills: {snap.healthBreakdown.timelinessScore}/15</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 space-y-2">
              <p className="text-xs font-medium text-[var(--muted-foreground)]">
                Monthly Summary ({formatMonthLabel(selectedMonth)})
              </p>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>Received Income</span>
                  <strong className="text-[#16A34A]">
                    {formatCurrency(sum?.receivedIncomePaise ?? 0)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Total Outflow</span>
                  <strong>{formatCurrency(sum?.totalOutflowPaise ?? 0)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Savings Rate</span>
                  <strong>
                    {sum?.savingsRatePercent !== null &&
                    sum?.savingsRatePercent !== undefined
                      ? `${sum.savingsRatePercent}%`
                      : "Unavailable"}
                  </strong>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--muted-foreground)]">
                  Future Expense Forecast
                </span>
                <Badge variant="warning">Estimate</Badge>
              </div>
              {snap.predictions.insufficientHistory ? (
                <p className="text-xs text-[var(--muted-foreground)] pt-1">
                  {snap.predictions.message}
                </p>
              ) : (
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span>Est. Next Month</span>
                    <strong>
                      {formatCurrency(
                        snap.predictions.estimatedNextMonthExpensePaise
                      )}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Active Recurring</span>
                    <strong>
                      {formatCurrency(snap.predictions.upcomingRecurringPaise)}
                    </strong>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)] pt-1">
                    {snap.predictions.message}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200 flex gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          This indicator is a transparent summary of your recorded SplitMate
          transactions—not a credit score, verified bank balance, or guaranteed
          financial advice.
        </span>
      </div>

      {/* Recommendations */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">
          Actionable Recommendations ({recs.length})
        </h2>
        {recs.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-[var(--muted-foreground)]">
              No active recommendations for {formatMonthLabel(selectedMonth)}.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {recs.map((rec) => (
              <Card key={rec.id} className="flex flex-col justify-between">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-base">{rec.title}</h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant={
                          rec.priority === "high"
                            ? "danger"
                            : rec.priority === "medium"
                            ? "warning"
                            : "secondary"
                        }
                      >
                        {rec.priority}
                      </Badge>
                      <Badge variant="default" className="capitalize">
                        {rec.category}
                      </Badge>
                    </div>
                  </div>

                  <p className="text-sm">{rec.explanation}</p>

                  {rec.supportingFigures.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {rec.supportingFigures.map((fig, idx) => (
                        <span
                          key={idx}
                          className="rounded-md bg-[var(--muted)] px-2 py-0.5 text-xs font-mono"
                        >
                          {fig}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="rounded-lg border border-[var(--border)] p-2.5 text-xs space-y-1">
                    <p>
                      <strong>Suggested Action:</strong> {rec.suggestedAction}
                    </p>
                    {rec.potentialImpactPaise ? (
                      <p className="text-[#16A34A] font-medium">
                        Estimated Potential Impact: ~
                        {formatCurrency(rec.potentialImpactPaise)}
                      </p>
                    ) : null}
                    <p className="text-[var(--muted-foreground)]">
                      Why: {rec.whyGenerated}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      Status: <strong className="capitalize">{rec.status}</strong>
                    </span>
                    <div className="flex gap-1.5">
                      {rec.status === "new" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => updateStatus(rec.id, "viewed")}
                        >
                          <Eye className="h-3.5 w-3.5" /> Viewed
                        </Button>
                      )}
                      {rec.status !== "applied" && (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => updateStatus(rec.id, "applied")}
                        >
                          <Check className="h-3.5 w-3.5" /> Apply
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(rec.id, "dismissed")}
                      >
                        <X className="h-3.5 w-3.5" /> Dismiss
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Spending Trend Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#2563EB]" /> 6-Month Income vs
            Expense Trend
          </CardTitle>
        </CardHeader>
        <CardContent className="h-64">
          <Bar
            data={trendData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "bottom" } },
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
