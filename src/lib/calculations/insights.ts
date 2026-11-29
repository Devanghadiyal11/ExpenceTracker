import { formatCurrency } from "@/lib/utilities/money";
import type { InsightCategory, InsightPriority } from "@/types";

export interface InsightsAnalysisInput {
  month: string;
  receivedIncomePaise: number;
  expectedIncomePaise: number;
  prevReceivedIncomePaise: number;
  sharedExpenseSharePaise: number;
  personalExpensePaise: number;
  commitmentsPaise: number;
  rentSharePaise: number;
  utilitiesSharePaise: number;
  groceriesSharePaise: number;
  totalOutflowPaise: number;
  prevTotalOutflowPaise: number;
  savingsEstimatePaise: number;
  savingsRatePercent: number | null;
  categoryTotals: { category: string; currentPaise: number; prevPaise: number }[];
  budgets: {
    category: string;
    limitPaise: number;
    spentPaise: number;
    percentUsed: number;
    exceeded: boolean;
  }[];
  overdueBillsCount: number;
  upcomingRecurringCount: number;
  upcomingRecurringPaise: number;
  largestTransactionPaise: number;
  largestTransactionTitle?: string;
  historyMonthsCount: number;
  avgHistoricalOutflowPaise: number;
}

export interface GeneratedInsightCandidate {
  dedupeKey: string;
  category: InsightCategory;
  title: string;
  explanation: string;
  supportingFigures: string[];
  whyGenerated: string;
  suggestedAction: string;
  potentialImpactPaise?: number;
  priority: InsightPriority;
}

/**
 * Transparent, documented 0-100 Financial Health Score.
 * Not a credit score or professional financial assessment.
 */
export function computeFinancialHealthScore(input: InsightsAnalysisInput) {
  // 1. Savings Rate (max 35 pts)
  let savingsScore = 15; // neutral when income is 0
  if (input.receivedIncomePaise > 0 && input.savingsRatePercent !== null) {
    if (input.savingsRatePercent >= 25) savingsScore = 35;
    else if (input.savingsRatePercent >= 15) savingsScore = 28;
    else if (input.savingsRatePercent >= 5) savingsScore = 20;
    else if (input.savingsRatePercent >= 0) savingsScore = 12;
    else savingsScore = 5;
  }

  // 2. Budget Adherence (max 25 pts)
  const exceededCount = input.budgets.filter((b) => b.exceeded).length;
  const budgetScore = Math.max(0, 25 - exceededCount * 8);

  // 3. Rent-to-Income Burden (max 25 pts)
  let rentBurdenScore = 18;
  if (input.receivedIncomePaise > 0) {
    const rentPct = (input.rentSharePaise / input.receivedIncomePaise) * 100;
    if (rentPct <= 25) rentBurdenScore = 25;
    else if (rentPct <= 35) rentBurdenScore = 20;
    else if (rentPct <= 45) rentBurdenScore = 12;
    else rentBurdenScore = 5;
  }

  // 4. Bill Timeliness (max 15 pts)
  const timelinessScore = Math.max(0, 15 - input.overdueBillsCount * 5);

  const healthScore =
    savingsScore + budgetScore + rentBurdenScore + timelinessScore;

  return {
    healthScore,
    healthBreakdown: {
      savingsScore,
      budgetScore,
      rentBurdenScore,
      timelinessScore,
    },
  };
}

export function computeFuturePredictions(input: InsightsAnalysisInput) {
  if (input.historyMonthsCount < 2 && input.upcomingRecurringPaise === 0) {
    return {
      insufficientHistory: true,
      estimatedNextMonthExpensePaise: 0,
      upcomingRecurringPaise: 0,
      estimatedRemainingAfterCommitmentsPaise: 0,
      message:
        "Insufficient historical data (need at least 2 months of recorded expenses or active recurring bills) to generate reliable forecasts.",
    };
  }

  const baseline =
    input.historyMonthsCount >= 2
      ? input.avgHistoricalOutflowPaise
      : input.totalOutflowPaise;
  const estimatedNextMonthExpensePaise = Math.max(
    baseline,
    input.upcomingRecurringPaise
  );
  const referenceIncome =
    input.receivedIncomePaise > 0
      ? input.receivedIncomePaise
      : input.expectedIncomePaise;
  const estimatedRemainingAfterCommitmentsPaise =
    referenceIncome - estimatedNextMonthExpensePaise;

  return {
    insufficientHistory: false,
    estimatedNextMonthExpensePaise,
    upcomingRecurringPaise: input.upcomingRecurringPaise,
    estimatedRemainingAfterCommitmentsPaise,
    message: `Forecast estimate based on ${input.historyMonthsCount} month(s) of recorded history and ${input.upcomingRecurringCount} active recurring bill(s).`,
  };
}

export function generateRuleBasedInsights(
  input: InsightsAnalysisInput
): GeneratedInsightCandidate[] {
  const candidates: GeneratedInsightCandidate[] = [];

  // 1. Insufficient data check
  if (
    input.totalOutflowPaise === 0 &&
    input.receivedIncomePaise === 0 &&
    input.expectedIncomePaise === 0
  ) {
    candidates.push({
      dedupeKey: "insufficient_data",
      category: "income",
      title: "Add Income & Expenses to Unlock Insights",
      explanation:
        "No income or expense transactions are recorded for this month yet.",
      supportingFigures: ["Received Income: ₹0", "Recorded Expenses: ₹0"],
      whyGenerated: "No financial records found for the selected month.",
      suggestedAction:
        "Record your monthly salary in Personal Finance and add your shared or personal expenses.",
      priority: "low",
    });
    return candidates;
  }

  // 2. Overdue Bills Alert
  if (input.overdueBillsCount > 0) {
    candidates.push({
      dedupeKey: "overdue_bills",
      category: "alert",
      title: `${input.overdueBillsCount} Overdue Household Bill(s)`,
      explanation: `You have ${input.overdueBillsCount} overdue bill(s) that need attention to avoid late fees.`,
      supportingFigures: [`Overdue bills: ${input.overdueBillsCount}`],
      whyGenerated: "One or more household bills passed their due date.",
      suggestedAction:
        "Open the Bills tab in your Monthly Household and record payment once settled.",
      priority: "high",
    });
  }

  // 3. Budget Exceeded or Approaching
  for (const b of input.budgets) {
    if (b.exceeded) {
      const overPaise = b.spentPaise - b.limitPaise;
      candidates.push({
        dedupeKey: `budget_exceeded_${b.category.toLowerCase()}`,
        category: "budget",
        title: `${b.category} Budget Exceeded`,
        explanation: `Your ${b.category} spending reached ${formatCurrency(
          b.spentPaise
        )}, exceeding your ${formatCurrency(b.limitPaise)} budget by ${formatCurrency(
          overPaise
        )}.`,
        supportingFigures: [
          `Spent: ${formatCurrency(b.spentPaise)}`,
          `Budget: ${formatCurrency(b.limitPaise)}`,
          `Usage: ${b.percentUsed}%`,
        ],
        whyGenerated: `${b.category} spending crossed 100% of your monthly budget.`,
        suggestedAction: `Pause non-essential ${b.category} purchases or adjust next month's budget to ${formatCurrency(
          Math.round(b.spentPaise * 0.9)
        )}.`,
        potentialImpactPaise: overPaise,
        priority: "high",
      });
    } else if (b.percentUsed >= 80) {
      candidates.push({
        dedupeKey: `budget_warning_${b.category.toLowerCase()}`,
        category: "budget",
        title: `Approaching ${b.category} Budget Limit`,
        explanation: `You have used ${b.percentUsed}% of your ${b.category} budget (${formatCurrency(
          b.spentPaise
        )} of ${formatCurrency(b.limitPaise)}).`,
        supportingFigures: [`Remaining: ${formatCurrency(b.limitPaise - b.spentPaise)}`],
        whyGenerated: `${b.category} spending reached ${b.percentUsed}% of limit.`,
        suggestedAction: `Keep remaining ${b.category} spending under ${formatCurrency(
          b.limitPaise - b.spentPaise
        )} this month.`,
        priority: "medium",
      });
    }
  }

  // 4. Category Month-over-Month Increase (>= 25% and >= ₹500 increase)
  for (const cat of input.categoryTotals) {
    if (cat.prevPaise > 0 && cat.currentPaise > cat.prevPaise) {
      const diff = cat.currentPaise - cat.prevPaise;
      const pctIncrease = Math.round((diff / cat.prevPaise) * 100);
      if (pctIncrease >= 25 && diff >= 50000) {
        const suggestedCap = Math.round((cat.prevPaise + cat.currentPaise) / 2);
        const potentialSave = Math.max(0, cat.currentPaise - suggestedCap);
        candidates.push({
          dedupeKey: `cat_spike_${cat.category.toLowerCase()}`,
          category: "spending",
          title: `${cat.category} Spending Increased (+${pctIncrease}%)`,
          explanation: `Your ${cat.category} spending increased from ${formatCurrency(
            cat.prevPaise
          )} last month to ${formatCurrency(cat.currentPaise)} this month.`,
          supportingFigures: [
            `Previous Month: ${formatCurrency(cat.prevPaise)}`,
            `Current Month: ${formatCurrency(cat.currentPaise)}`,
            `Increase: +${formatCurrency(diff)}`,
          ],
          whyGenerated: `${cat.category} rose by ${pctIncrease}% compared to last month.`,
          suggestedAction: `Consider setting a monthly ${cat.category} budget of ${formatCurrency(
            suggestedCap
          )}.`,
          potentialImpactPaise: potentialSave,
          priority: pctIncrease >= 50 ? "high" : "medium",
        });
      }
    }
  }

  // 5. Rent-to-Income Insight
  if (input.receivedIncomePaise > 0 && input.rentSharePaise > 0) {
    const rentPct = Math.round(
      (input.rentSharePaise / input.receivedIncomePaise) * 100
    );
    if (rentPct > 35) {
      candidates.push({
        dedupeKey: "high_rent_ratio",
        category: "household",
        title: `Rent Takes ${rentPct}% of Received Income`,
        explanation: `Your rent share (${formatCurrency(
          input.rentSharePaise
        )}) is ${rentPct}% of your received income (${formatCurrency(
          input.receivedIncomePaise
        )}), above the 30% guideline.`,
        supportingFigures: [
          `Rent Share: ${formatCurrency(input.rentSharePaise)}`,
          `Received Income: ${formatCurrency(input.receivedIncomePaise)}`,
        ],
        whyGenerated: "Rent-to-income ratio exceeded 35%.",
        suggestedAction:
          "Balance higher housing cost by capping discretionary personal & dining budgets.",
        priority: "medium",
      });
    }
  }

  // 6. Pending Income vs Zero Income
  if (input.receivedIncomePaise === 0 && input.expectedIncomePaise > 0) {
    candidates.push({
      dedupeKey: "income_pending",
      category: "income",
      title: "Expected Income Not Yet Marked Received",
      explanation: `You have ${formatCurrency(
        input.expectedIncomePaise
      )} in expected income, while ₹0 is marked received so far.`,
      supportingFigures: [
        `Expected: ${formatCurrency(input.expectedIncomePaise)}`,
        `Received: ₹0`,
      ],
      whyGenerated: "Expected income is pending confirmation.",
      suggestedAction:
        "Mark your salary or freelance income as Received once credited so your savings estimate updates.",
      priority: "medium",
    });
  } else if (
    input.receivedIncomePaise > 0 &&
    input.savingsRatePercent !== null &&
    input.savingsRatePercent < 15
  ) {
    const targetSavings = Math.round(input.receivedIncomePaise * 0.2);
    const gap = Math.max(0, targetSavings - input.savingsEstimatePaise);
    candidates.push({
      dedupeKey: "savings_target",
      category: "savings",
      title: "Boost Your Monthly Savings Rate",
      explanation: `Your estimated savings rate is ${input.savingsRatePercent}% (${formatCurrency(
        input.savingsEstimatePaise
      )}). Aiming for 20% (${formatCurrency(targetSavings)}) improves financial resilience.`,
      supportingFigures: [
        `Received Income: ${formatCurrency(input.receivedIncomePaise)}`,
        `Total Outflow: ${formatCurrency(input.totalOutflowPaise)}`,
        `Estimated Savings: ${formatCurrency(input.savingsEstimatePaise)}`,
      ],
      whyGenerated: "Estimated savings rate is below 15%.",
      suggestedAction: `Try trimming ${formatCurrency(
        gap
      )} across top discretionary categories next month.`,
      potentialImpactPaise: gap,
      priority: input.savingsEstimatePaise < 0 ? "high" : "medium",
    });
  }

  // 7. Upcoming Recurring Bills
  if (input.upcomingRecurringCount > 0) {
    candidates.push({
      dedupeKey: "upcoming_recurring",
      category: "prediction",
      title: `${input.upcomingRecurringCount} Upcoming Recurring Bill(s)`,
      explanation: `You have ${input.upcomingRecurringCount} active recurring bill(s) totaling approximately ${formatCurrency(
        input.upcomingRecurringPaise
      )}.`,
      supportingFigures: [
        `Estimated Recurring Total: ${formatCurrency(
          input.upcomingRecurringPaise
        )}`,
      ],
      whyGenerated: "Active recurring templates detected in your households.",
      suggestedAction:
        "Keep at least this amount reserved from your available income before discretionary spending.",
      priority: "low",
    });
  }

  // 8. Large Single Transaction Alert
  if (
    input.totalOutflowPaise > 0 &&
    input.largestTransactionPaise >= 200000 &&
    input.largestTransactionPaise / input.totalOutflowPaise >= 0.4
  ) {
    candidates.push({
      dedupeKey: "large_transaction",
      category: "alert",
      title: "Large Expense Share Detected",
      explanation: `"${
        input.largestTransactionTitle || "An expense"
      }" (${formatCurrency(
        input.largestTransactionPaise
      )}) accounts for ${Math.round(
        (input.largestTransactionPaise / input.totalOutflowPaise) * 100
      )}% of your monthly spending.`,
      supportingFigures: [
        `Amount: ${formatCurrency(input.largestTransactionPaise)}`,
      ],
      whyGenerated: "Single transaction exceeded 40% of monthly outflow.",
      suggestedAction:
        "Verify the split participants and mark any one-time cost separately from recurring budgets.",
      priority: "low",
    });
  }

  return candidates;
}
