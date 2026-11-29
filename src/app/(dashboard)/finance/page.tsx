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
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

const Bar = dynamic(() => import("react-chartjs-2").then((m) => m.Bar), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

interface IncomeItem {
  id: string;
  sourceName: string;
  category: string;
  amountPaise: number;
  frequency: string;
  status: string;
  expectedDate: string;
  receivedDate?: string;
  effectiveMonth: string;
  description?: string;
  visibility: "private" | "shared";
  sharedWithGroupIds: string[];
}

interface PersonalExpenseItem {
  id: string;
  title: string;
  category: string;
  amountPaise: number;
  expenseDate: string;
  isCommitment: boolean;
}

interface SummaryData {
  month: string;
  expectedIncomePaise: number;
  receivedIncomePaise: number;
  sharedExpenseSharePaise: number;
  rentSharePaise: number;
  utilitiesSharePaise: number;
  groceriesSharePaise: number;
  personalExpensePaise: number;
  commitmentsPaise: number;
  settlementsPaidPaise: number;
  totalOutflowPaise: number;
  savingsEstimatePaise: number;
  remainingAvailablePaise: number;
  savingsRatePercent: number | null;
  expenseToIncomeRatioPercent: number | null;
  incomePercentages: {
    rent: number | null;
    utilities: number | null;
    groceries: number | null;
    personal: number | null;
    commitments: number | null;
    saved: number | null;
  };
  budgets: {
    id: string;
    category: string;
    limitPaise: number;
    spentPaise: number;
    percentUsed: number;
    exceeded: boolean;
  }[];
  trend6Months: {
    month: string;
    receivedIncomePaise: number;
    totalOutflowPaise: number;
    savingsEstimatePaise: number;
  }[];
}

type FinanceTab =
  | "dashboard"
  | "income"
  | "history"
  | "analysis"
  | "budgets";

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

export default function PersonalFinancePage() {
  const currentYm = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentYm);
  const [activeTab, setActiveTab] = useState<FinanceTab>("dashboard");

  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [monthIncomes, setMonthIncomes] = useState<IncomeItem[]>([]);
  const [allIncomes, setAllIncomes] = useState<IncomeItem[]>([]);
  const [personalExps, setPersonalExps] = useState<PersonalExpenseItem[]>([]);
  const [households, setHouseholds] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Add Income Modal
  const [incModalOpen, setIncModalOpen] = useState(false);
  const [incSource, setIncSource] = useState("");
  const [incCategory, setIncCategory] = useState("salary");
  const [incAmount, setIncAmount] = useState("");
  const [incFreq, setIncFreq] = useState("monthly");
  const [incStatus, setIncStatus] = useState("received");
  const [incExpectedDate, setIncExpectedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [incVisibility, setIncVisibility] = useState<"private" | "shared">("private");
  const [incSharedGroups, setIncSharedGroups] = useState<string[]>([]);

  // Add Personal Expense / Commitment Modal
  const [peModalOpen, setPeModalOpen] = useState(false);
  const [peTitle, setPeTitle] = useState("");
  const [peCategory, setPeCategory] = useState("Personal");
  const [peAmount, setPeAmount] = useState("");
  const [peDate, setPeDate] = useState(new Date().toISOString().slice(0, 10));
  const [peIsCommitment, setPeIsCommitment] = useState(false);

  // Add Budget Form
  const [budgetCat, setBudgetCat] = useState("Total");
  const [budgetLimit, setBudgetLimit] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [sumRes, mIncRes, allIncRes, peRes, hhRes] = await Promise.all([
        fetch(`/api/finance/summary?month=${selectedMonth}`),
        fetch(`/api/finance/incomes?month=${selectedMonth}`),
        fetch("/api/finance/incomes"),
        fetch(`/api/finance/personal-expenses?month=${selectedMonth}`),
        fetch("/api/groups?moduleType=MONTHLY"),
      ]);

      if (sumRes.ok) setSummary(await sumRes.json());
      if (mIncRes.ok) {
        const d = await mIncRes.json();
        setMonthIncomes(d.incomes || []);
      }
      if (allIncRes.ok) {
        const d = await allIncRes.json();
        setAllIncomes(d.incomes || []);
      }
      if (peRes.ok) {
        const d = await peRes.json();
        setPersonalExps(d.personalExpenses || []);
      }
      if (hhRes.ok) {
        const d = await hhRes.json();
        setHouseholds(d.groups || []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    void Promise.resolve().then(() => loadAll());
  }, [loadAll]);

  const handleAddIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/finance/incomes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceName: incSource,
        category: incCategory,
        amountRupees: incAmount,
        frequency: incFreq,
        status: incStatus,
        expectedDate: incExpectedDate,
        receivedDate: incStatus === "received" ? incExpectedDate : null,
        visibility: incVisibility,
        sharedWithGroupIds: incVisibility === "shared" ? incSharedGroups : [],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to save income");
      return;
    }
    toast.success("Income record saved!");
    setIncModalOpen(false);
    setIncSource("");
    setIncAmount("");
    loadAll();
  };

  const handleMarkIncomeStatus = async (
    id: string,
    status: "received" | "cancelled"
  ) => {
    const res = await fetch("/api/finance/incomes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        status,
        ...(status === "received"
          ? { receivedDate: new Date().toISOString().slice(0, 10) }
          : {}),
      }),
    });
    if (res.ok) {
      toast.success(`Marked as ${status}`);
      loadAll();
    }
  };

  const handleDeleteIncome = async (id: string) => {
    if (!confirm("Delete this income record?")) return;
    const res = await fetch(`/api/finance/incomes?id=${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Income deleted");
      loadAll();
    }
  };

  const handleAddPersonalExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/finance/personal-expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: peTitle,
        category: peCategory,
        amountRupees: peAmount,
        expenseDate: peDate,
        isCommitment: peIsCommitment,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to add personal expense");
      return;
    }
    toast.success(peIsCommitment ? "Commitment added!" : "Personal expense added!");
    setPeModalOpen(false);
    setPeTitle("");
    setPeAmount("");
    loadAll();
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/finance/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        month: selectedMonth,
        category: budgetCat,
        limitRupees: budgetLimit,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to save budget");
      return;
    }
    toast.success(`Budget saved for ${budgetCat}`);
    setBudgetLimit("");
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

  const trendChartData = {
    labels: summary?.trend6Months.map((t) => t.month) || [],
    datasets: [
      {
        label: "Received Income (₹)",
        data:
          summary?.trend6Months.map((t) => t.receivedIncomePaise / 100) || [],
        backgroundColor: "#16A34A",
        borderRadius: 6,
      },
      {
        label: "Total Expenses (₹)",
        data: summary?.trend6Months.map((t) => t.totalOutflowPaise / 100) || [],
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
          <h1 className="text-2xl font-bold tracking-tight">Personal Finance</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Private salary, personal expenses, budgets, and savings analysis.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setIncModalOpen(true)}>
            <Plus className="h-4 w-4" /> Add Income
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPeModalOpen(true)}
          >
            <Plus className="h-4 w-4" /> Personal Expense
          </Button>
        </div>
      </div>

      {/* Month Selector */}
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
              {formatMonthLabel(selectedMonth)}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {selectedMonth !== currentYm && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSelectedMonth(currentYm)}
              >
                Current
              </Button>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
            <Lock className="h-3.5 w-3.5 text-[#16A34A]" /> Private by default
          </span>
        </CardContent>
      </Card>

      {/* 5 Tabs */}
      <div className="flex overflow-x-auto no-scrollbar gap-1 rounded-lg bg-[var(--muted)] p-1">
        {(
          [
            { id: "dashboard", label: "Personal Finance" },
            { id: "income", label: `Income & Salary (${monthIncomes.length})` },
            { id: "history", label: `Income History (${allIncomes.length})` },
            { id: "analysis", label: "Spending Analysis" },
            { id: "budgets", label: `Monthly Budget (${summary?.budgets.length ?? 0})` },
          ] as { id: FinanceTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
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

      {/* TAB 1: PERSONAL FINANCE DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-5">
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Card className="border-l-4 border-l-[#16A34A]">
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Received Income
                </p>
                <p className="mt-1 text-lg sm:text-2xl font-bold text-[#16A34A]">
                  {formatCurrency(summary?.receivedIncomePaise ?? 0)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  Expected: {formatCurrency(summary?.expectedIncomePaise ?? 0)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Shared Expense Share
                </p>
                <p className="mt-1 text-lg sm:text-2xl font-bold">
                  {formatCurrency(summary?.sharedExpenseSharePaise ?? 0)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  Household & plans share
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Personal & Commitments
                </p>
                <p className="mt-1 text-lg sm:text-2xl font-bold">
                  {formatCurrency(
                    (summary?.personalExpensePaise ?? 0) +
                      (summary?.commitmentsPaise ?? 0)
                  )}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  Settlements paid:{" "}
                  {formatCurrency(summary?.settlementsPaidPaise ?? 0)}
                </p>
              </CardContent>
            </Card>

            <Card className="border-l-4 border-l-[#2563EB]">
              <CardContent className="p-3.5 sm:p-4">
                <p className="text-xs text-[var(--muted-foreground)]">
                  Savings Estimate
                </p>
                <p
                  className={`mt-1 text-lg sm:text-2xl font-bold ${
                    (summary?.savingsEstimatePaise ?? 0) >= 0
                      ? "text-[#2563EB]"
                      : "text-[#DC2626]"
                  }`}
                >
                  {formatCurrency(summary?.savingsEstimatePaise ?? 0)}
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                  {summary?.savingsRatePercent !== null &&
                  summary?.savingsRatePercent !== undefined
                    ? `Savings rate: ${summary.savingsRatePercent}%`
                    : "Rate unavailable (₹0 income)"}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200 flex gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              <strong>Estimate Notice:</strong> Savings Estimate (
              {formatCurrency(summary?.savingsEstimatePaise ?? 0)}) and Remaining
              Available ({formatCurrency(summary?.remainingAvailablePaise ?? 0)})
              are calculated from recorded SplitMate transactions, not a verified
              bank balance.
            </span>
          </div>

          {/* Personal Expenses & Commitments List */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>
                Personal Expenses & Commitments ({personalExps.length})
              </CardTitle>
              <Button size="sm" onClick={() => setPeModalOpen(true)}>
                <Plus className="h-4 w-4" /> Add
              </Button>
            </CardHeader>
            <CardContent>
              {personalExps.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                  No personal expenses recorded in {formatMonthLabel(selectedMonth)}.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)] text-sm">
                  {personalExps.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <div>
                        <p className="font-medium">
                          {p.title}{" "}
                          {p.isCommitment && (
                            <Badge variant="warning" className="ml-1">
                              Commitment
                            </Badge>
                          )}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {p.category} •{" "}
                          {new Date(p.expenseDate).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {formatCurrency(p.amountPaise)}
                        </span>
                        <button
                          onClick={async () => {
                            if (!confirm("Delete this personal expense?")) return;
                            const res = await fetch(
                              `/api/finance/personal-expenses?id=${p.id}`,
                              { method: "DELETE" }
                            );
                            if (res.ok) {
                              toast.success("Deleted");
                              loadAll();
                            }
                          }}
                          className="p-1.5 text-[#DC2626]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: INCOME & SALARY */}
      {activeTab === "income" && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>
              Income & Salary — {formatMonthLabel(selectedMonth)}
            </CardTitle>
            <Button size="sm" onClick={() => setIncModalOpen(true)}>
              <Plus className="h-4 w-4" /> Add Income
            </Button>
          </CardHeader>
          <CardContent>
            {monthIncomes.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No income records for {formatMonthLabel(selectedMonth)}.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {monthIncomes.map((inc) => (
                  <div
                    key={inc.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{inc.sourceName}</span>
                        <Badge variant="secondary" className="capitalize">
                          {inc.category.replace("_", " ")}
                        </Badge>
                        <Badge
                          variant={
                            inc.status === "received"
                              ? "success"
                              : inc.status === "cancelled"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {inc.status}
                        </Badge>
                        <Badge variant="default">
                          {inc.visibility === "shared" ? (
                            <span className="inline-flex items-center gap-1">
                              <Share2 className="h-3 w-3" /> Shared
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <Lock className="h-3 w-3" /> Private
                            </span>
                          )}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--muted-foreground)] mt-1 capitalize">
                        {inc.frequency.replace("_", " ")} • Expected{" "}
                        {new Date(inc.expectedDate).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base">
                        {formatCurrency(inc.amountPaise)}
                      </span>
                      {inc.status === "expected" && (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => handleMarkIncomeStatus(inc.id, "received")}
                        >
                          Mark Received
                        </Button>
                      )}
                      <button
                        onClick={() => handleDeleteIncome(inc.id)}
                        className="p-1.5 text-[#DC2626]"
                        title="Delete income"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: INCOME HISTORY */}
      {activeTab === "history" && (
        <Card>
          <CardHeader>
            <CardTitle>Historical Income Records ({allIncomes.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {allIncomes.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--muted-foreground)]">
                No historical income records yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)] text-sm">
                {allIncomes.map((inc) => (
                  <div
                    key={inc.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <p className="font-medium">
                        {inc.sourceName} ({inc.effectiveMonth})
                      </p>
                      <p className="text-xs text-[var(--muted-foreground)] capitalize">
                        {inc.category.replace("_", " ")} • {inc.status} •{" "}
                        {inc.visibility}
                      </p>
                    </div>
                    <span className="font-bold">
                      {formatCurrency(inc.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: SPENDING ANALYSIS */}
      {activeTab === "analysis" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>6-Month Income vs Expense</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <Bar
                data={trendChartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "bottom" } },
                }}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Income Allocation ({formatMonthLabel(selectedMonth)})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {[
                {
                  label: "Rent Share",
                  amt: summary?.rentSharePaise ?? 0,
                  pct: summary?.incomePercentages.rent,
                },
                {
                  label: "Utilities Share",
                  amt: summary?.utilitiesSharePaise ?? 0,
                  pct: summary?.incomePercentages.utilities,
                },
                {
                  label: "Groceries Share",
                  amt: summary?.groceriesSharePaise ?? 0,
                  pct: summary?.incomePercentages.groceries,
                },
                {
                  label: "Personal Expenses",
                  amt: summary?.personalExpensePaise ?? 0,
                  pct: summary?.incomePercentages.personal,
                },
                {
                  label: "Financial Commitments",
                  amt: summary?.commitmentsPaise ?? 0,
                  pct: summary?.incomePercentages.commitments,
                },
                {
                  label: "Savings Estimate",
                  amt: summary?.savingsEstimatePaise ?? 0,
                  pct: summary?.incomePercentages.saved,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between border-b border-[var(--border)] pb-2 last:border-0"
                >
                  <span>{row.label}</span>
                  <span className="font-semibold">
                    {formatCurrency(row.amt)}{" "}
                    <span className="text-xs text-[var(--muted-foreground)]">
                      ({row.pct !== null && row.pct !== undefined ? `${row.pct}%` : "N/A"})
                    </span>
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: MONTHLY BUDGET */}
      {activeTab === "budgets" && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>
                Set Monthly Budget ({formatMonthLabel(selectedMonth)})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleSaveBudget}
                className="flex flex-wrap gap-2 items-end"
              >
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-xs font-medium mb-1">
                    Category
                  </label>
                  <Select
                    value={budgetCat}
                    onChange={(e) => setBudgetCat(e.target.value)}
                  >
                    <option value="Total">Total Monthly Spending</option>
                    <option value="Rent">Rent</option>
                    <option value="Utilities">Utilities</option>
                    <option value="Groceries">Groceries</option>
                    <option value="Personal">Personal Expenses</option>
                  </Select>
                </div>
                <div className="w-36">
                  <label className="block text-xs font-medium mb-1">
                    Limit (₹)
                  </label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="1"
                    value={budgetLimit}
                    onChange={(e) => setBudgetLimit(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit">Save Budget</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Budget Progress & Warnings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!summary || summary.budgets.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                  No budgets set for {formatMonthLabel(selectedMonth)}.
                </p>
              ) : (
                summary.budgets.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-lg border border-[var(--border)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold flex items-center gap-1.5">
                        {b.exceeded ? (
                          <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                        )}
                        {b.category}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs">
                          {formatCurrency(b.spentPaise)} /{" "}
                          {formatCurrency(b.limitPaise)} ({b.percentUsed}%)
                        </span>
                        <button
                          onClick={async () => {
                            const res = await fetch(
                              `/api/finance/budgets?id=${b.id}`,
                              { method: "DELETE" }
                            );
                            if (res.ok) loadAll();
                          }}
                          className="text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--muted)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          b.exceeded ? "bg-[#DC2626]" : "bg-[#16A34A]"
                        }`}
                        style={{ width: `${Math.min(100, b.percentUsed)}%` }}
                      />
                    </div>
                    {b.exceeded && (
                      <p className="text-xs text-[#DC2626] font-medium">
                        Budget exceeded by{" "}
                        {formatCurrency(b.spentPaise - b.limitPaise)}!
                      </p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ADD INCOME MODAL */}
      <Modal
        open={incModalOpen}
        onClose={() => setIncModalOpen(false)}
        title="Add Income / Salary"
      >
        <form onSubmit={handleAddIncome} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">
                Income Source *
              </label>
              <Input
                placeholder="e.g. Monthly Salary, Freelance"
                value={incSource}
                onChange={(e) => setIncSource(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Amount (₹) *</label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="1"
                value={incAmount}
                onChange={(e) => setIncAmount(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={incCategory}
                onChange={(e) => setIncCategory(e.target.value)}
              >
                <option value="salary">Monthly Salary</option>
                <option value="part_time">Part-time</option>
                <option value="freelance">Freelance</option>
                <option value="business">Business</option>
                <option value="other">Other</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Frequency</label>
              <Select
                value={incFreq}
                onChange={(e) => setIncFreq(e.target.value)}
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="yearly">Yearly</option>
                <option value="one_time">One-time</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Status</label>
              <Select
                value={incStatus}
                onChange={(e) => setIncStatus(e.target.value)}
              >
                <option value="received">Received</option>
                <option value="expected">Expected</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Date</label>
              <Input
                type="date"
                value={incExpectedDate}
                onChange={(e) => setIncExpectedDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Privacy</label>
              <Select
                value={incVisibility}
                onChange={(e) =>
                  setIncVisibility(e.target.value as "private" | "shared")
                }
              >
                <option value="private">Private (Only You)</option>
                <option value="shared">Share with Selected Households</option>
              </Select>
            </div>
          </div>

          {incVisibility === "shared" && households.length > 0 && (
            <div className="rounded-lg border border-[var(--border)] p-3 space-y-1.5">
              <p className="text-xs font-medium">
                Select Households Authorized to View This Income:
              </p>
              {households.map((h) => (
                <label
                  key={h.id}
                  className="flex items-center gap-2 text-sm cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={incSharedGroups.includes(h.id)}
                    onChange={() =>
                      setIncSharedGroups((prev) =>
                        prev.includes(h.id)
                          ? prev.filter((x) => x !== h.id)
                          : [...prev, h.id]
                      )
                    }
                  />
                  <span>{h.name}</span>
                </label>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIncModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save Income</Button>
          </div>
        </form>
      </Modal>

      {/* ADD PERSONAL EXPENSE / COMMITMENT MODAL */}
      <Modal
        open={peModalOpen}
        onClose={() => setPeModalOpen(false)}
        title="Add Personal Expense / Commitment"
      >
        <form onSubmit={handleAddPersonalExpense} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Title *</label>
              <Input
                placeholder="e.g. Gym, SIP, Personal Shopping"
                value={peTitle}
                onChange={(e) => setPeTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Amount (₹) *</label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="1"
                value={peAmount}
                onChange={(e) => setPeAmount(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Input
                value={peCategory}
                onChange={(e) => setPeCategory(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Date</label>
              <Input
                type="date"
                value={peDate}
                onChange={(e) => setPeDate(e.target.value)}
                required
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={peIsCommitment}
              onChange={(e) => setPeIsCommitment(e.target.checked)}
            />
            <span>Mark as Financial Commitment (EMI / SIP / Loan)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPeModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
