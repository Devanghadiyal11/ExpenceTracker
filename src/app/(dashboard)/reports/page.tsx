"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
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
import autoTable from "jspdf-autotable";
import { Download, FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, paiseToRupeesString } from "@/lib/utilities/money";

const Bar = dynamic(() => import("react-chartjs-2").then((m) => m.Bar), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});
const Pie = dynamic(() => import("react-chartjs-2").then((m) => m.Pie), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend
);

interface ReportData {
  monthlySpending: { month: string; amountPaise: number }[];
  categoryBreakdown: { category: string; amountPaise: number }[];
  groupBreakdown: { groupName: string; amountPaise: number }[];
  totals: {
    totalAmountPaise: number;
    totalPaidPaise: number;
    totalSharePaise: number;
    count: number;
  };
  rows: {
    id: string;
    date: string;
    title: string;
    category: string;
    groupName: string;
    totalAmountPaise: number;
    myPaidPaise: number;
    mySharePaise: number;
    splitType: string;
  }[];
}

export default function ReportsPage() {
  const [report, setReport] = useState<ReportData | null>(null);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [groupId, setGroupId] = useState("");
  const [category, setCategory] = useState("");

  const loadReports = useCallback(async () => {
    const params = new URLSearchParams();
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    if (groupId) params.set("groupId", groupId);
    if (category) params.set("category", category);

    const [repRes, grpRes] = await Promise.all([
      fetch(`/api/reports?${params.toString()}`),
      fetch("/api/groups"),
    ]);
    if (repRes.ok) setReport(await repRes.json());
    if (grpRes.ok) {
      const g = await grpRes.json();
      setGroups(g.groups || []);
    }
  }, [startDate, endDate, groupId, category]);

  useEffect(() => {
    void Promise.resolve().then(() => loadReports());
  }, [loadReports]);

  const exportCsv = () => {
    if (!report || report.rows.length === 0) return;
    const headers = [
      "Date",
      "Title",
      "Category",
      "Group",
      "Total (INR)",
      "You Paid (INR)",
      "Your Share (INR)",
      "Split Type",
    ];
    const csvRows = [
      headers.join(","),
      ...report.rows.map((r) =>
        [
          r.date,
          `"${r.title.replace(/"/g, '""')}"`,
          `"${r.category}"`,
          `"${r.groupName}"`,
          paiseToRupeesString(r.totalAmountPaise),
          paiseToRupeesString(r.myPaidPaise),
          paiseToRupeesString(r.mySharePaise),
          r.splitType,
        ].join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `splitmate-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    if (!report || report.rows.length === 0) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("SplitMate Expense Report", 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Generated on ${new Date().toLocaleDateString("en-IN")} • Total: INR ${paiseToRupeesString(
        report.totals.totalAmountPaise
      )}`,
      14,
      25
    );

    autoTable(doc, {
      startY: 32,
      head: [["Date", "Title", "Category", "Group", "Total (INR)", "Your Share (INR)"]],
      body: report.rows.map((r) => [
        r.date,
        r.title,
        r.category,
        r.groupName,
        paiseToRupeesString(r.totalAmountPaise),
        paiseToRupeesString(r.mySharePaise),
      ]),
    });

    doc.save(`splitmate-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const monthlyChartData = {
    labels: report?.monthlySpending.map((m) => m.month) || [],
    datasets: [
      {
        label: "Monthly Spending (₹)",
        data: report?.monthlySpending.map((m) => m.amountPaise / 100) || [],
        backgroundColor: "#2563EB",
        borderRadius: 6,
      },
    ],
  };

  const categoryChartData = {
    labels: report?.categoryBreakdown.map((c) => c.category) || [],
    datasets: [
      {
        data: report?.categoryBreakdown.map((c) => c.amountPaise / 100) || [],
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

  const groupChartData = {
    labels: report?.groupBreakdown.map((g) => g.groupName) || [],
    datasets: [
      {
        label: "Group Total (₹)",
        data: report?.groupBreakdown.map((g) => g.amountPaise / 100) || [],
        backgroundColor: "#16A34A",
        borderRadius: 6,
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Visual spending insights powered by live MongoDB expense records.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={exportCsv}
            disabled={!report || report.rows.length === 0}
          >
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button
            variant="outline"
            onClick={exportPdf}
            disabled={!report || report.rows.length === 0}
          >
            <FileText className="h-4 w-4" /> Export PDF
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 grid gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-medium mb-1">Start Date</label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">End Date</label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Group</label>
            <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="">All Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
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
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Summary Totals */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-[var(--muted-foreground)]">Filtered Total</p>
            <p className="mt-1 text-2xl font-bold">
              {formatCurrency(report?.totals.totalAmountPaise ?? 0)}
            </p>
            <p className="text-xs text-[var(--muted-foreground)]">
              {report?.totals.count ?? 0} expenses
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-[var(--muted-foreground)]">Your Paid</p>
            <p className="mt-1 text-2xl font-bold text-[#16A34A]">
              {formatCurrency(report?.totals.totalPaidPaise ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-[var(--muted-foreground)]">Your Share</p>
            <p className="mt-1 text-2xl font-bold">
              {formatCurrency(report?.totals.totalSharePaise ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monthly Spending</CardTitle>
          </CardHeader>
          <CardContent>
            {report && report.monthlySpending.length > 0 ? (
              <Bar data={monthlyChartData} />
            ) : (
              <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                No data for selected filters
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Category-wise Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="max-h-80 flex items-center justify-center">
            {report && report.categoryBreakdown.length > 0 ? (
              <Pie data={categoryChartData} />
            ) : (
              <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
                No data for selected filters
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Group Expense Comparison</CardTitle>
        </CardHeader>
        <CardContent>
          {report && report.groupBreakdown.length > 0 ? (
            <Bar data={groupChartData} />
          ) : (
            <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
              No group spending data available
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
