import { describe, it, expect } from "vitest";
import {
  computeFinancialHealthScore,
  computeFuturePredictions,
  generateRuleBasedInsights,
  type InsightsAnalysisInput,
} from "@/lib/calculations/insights";

function makeBaseInput(
  overrides: Partial<InsightsAnalysisInput> = {}
): InsightsAnalysisInput {
  return {
    month: "2026-11",
    receivedIncomePaise: 5000000, // 50,000
    expectedIncomePaise: 5000000,
    prevReceivedIncomePaise: 5000000,
    sharedExpenseSharePaise: 1200000,
    personalExpensePaise: 500000,
    commitmentsPaise: 300000,
    rentSharePaise: 1000000,
    utilitiesSharePaise: 100000,
    groceriesSharePaise: 100000,
    totalOutflowPaise: 2000000,
    prevTotalOutflowPaise: 1800000,
    savingsEstimatePaise: 3000000,
    savingsRatePercent: 60,
    categoryTotals: [],
    budgets: [],
    overdueBillsCount: 0,
    upcomingRecurringCount: 0,
    upcomingRecurringPaise: 0,
    largestTransactionPaise: 0,
    historyMonthsCount: 3,
    avgHistoricalOutflowPaise: 1900000,
    ...overrides,
  };
}

describe("SplitMate AI Smart Insights Engine", () => {
  it("handles zero-income & no historical data gracefully without dividing by zero", () => {
    const input = makeBaseInput({
      receivedIncomePaise: 0,
      expectedIncomePaise: 0,
      totalOutflowPaise: 0,
      savingsEstimatePaise: 0,
      savingsRatePercent: null,
      historyMonthsCount: 0,
      avgHistoricalOutflowPaise: 0,
    });

    const pred = computeFuturePredictions(input);
    expect(pred.insufficientHistory).toBe(true);

    const recs = generateRuleBasedInsights(input);
    expect(recs).toHaveLength(1);
    expect(recs[0].dedupeKey).toBe("insufficient_data");
  });

  it("detects category spending spike (e.g. Groceries ₹2,000 -> ₹3,000)", () => {
    const input = makeBaseInput({
      categoryTotals: [
        { category: "Groceries", currentPaise: 300000, prevPaise: 200000 },
      ],
    });
    const recs = generateRuleBasedInsights(input);
    const spike = recs.find((r) => r.dedupeKey === "cat_spike_groceries");
    expect(spike).toBeDefined();
    expect(spike?.potentialImpactPaise).toBe(50000);
  });

  it("flags income not yet received, overdue bills, and exceeded budgets", () => {
    const input = makeBaseInput({
      receivedIncomePaise: 0,
      expectedIncomePaise: 4000000,
      savingsRatePercent: null,
      overdueBillsCount: 2,
      budgets: [
        {
          category: "Personal",
          limitPaise: 200000,
          spentPaise: 300000,
          percentUsed: 150,
          exceeded: true,
        },
      ],
    });

    const recs = generateRuleBasedInsights(input);
    expect(recs.some((r) => r.dedupeKey === "income_pending")).toBe(true);
    expect(recs.some((r) => r.dedupeKey === "overdue_bills")).toBe(true);
    expect(recs.some((r) => r.dedupeKey === "budget_exceeded_personal")).toBe(
      true
    );

    const { healthScore } = computeFinancialHealthScore(input);
    expect(healthScore).toBeLessThan(80);
  });

  it("flags high rent-to-income ratio and upcoming recurring bills", () => {
    const input = makeBaseInput({
      receivedIncomePaise: 2000000,
      rentSharePaise: 900000, // 45%
      upcomingRecurringCount: 2,
      upcomingRecurringPaise: 950000,
    });
    const recs = generateRuleBasedInsights(input);
    expect(recs.some((r) => r.dedupeKey === "high_rent_ratio")).toBe(true);
    expect(recs.some((r) => r.dedupeKey === "upcoming_recurring")).toBe(true);
  });
});
