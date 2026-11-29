import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { toObjectId } from "@/lib/permissions/access";
import { getPersonalFinancialSummary } from "./finance.service";
import {
  computeFinancialHealthScore,
  computeFuturePredictions,
  generateRuleBasedInsights,
  type InsightsAnalysisInput,
} from "@/lib/calculations/insights";
import { enhanceInsightsWithAi } from "@/lib/ai/provider";
import type { InsightStatus } from "@/types";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

function shiftMonth(ym: string, delta: number): string {
  const d = new Date(`${ym}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

export async function getOrGenerateSmartInsights(
  db: Db,
  userId: ObjectId,
  month: string,
  forceRefresh = false
) {
  const {
    aiAnalysisSnapshots,
    aiInsights,
    expenses,
    personalExpenses,
    recurringExpenses,
    groupMembers,
  } = getCollections(db);

  const existingSnapshot = await aiAnalysisSnapshots.findOne({ userId, month });
  const isFresh =
    existingSnapshot &&
    Date.now() - existingSnapshot.generatedAt.getTime() < CACHE_TTL_MS;

  if (isFresh && !forceRefresh) {
    const [insightsDocs, summary] = await Promise.all([
      aiInsights
        .find({ userId, month, status: { $ne: "dismissed" } })
        .sort({ priority: 1, generatedAt: -1 })
        .toArray(),
      getPersonalFinancialSummary(db, userId, month),
    ]);
    return {
      snapshot: {
        healthScore: existingSnapshot.healthScore,
        healthBreakdown: existingSnapshot.healthBreakdown,
        predictions: existingSnapshot.predictions,
        isAiEnhanced: existingSnapshot.isAiEnhanced,
        generatedAt: existingSnapshot.generatedAt.toISOString(),
      },
      summary,
      recommendations: insightsDocs.map((d) => ({
        id: d._id.toHexString(),
        category: d.category,
        title: d.title,
        explanation: d.explanation,
        supportingFigures: d.supportingFigures,
        whyGenerated: d.whyGenerated,
        suggestedAction: d.suggestedAction,
        potentialImpactPaise: d.potentialImpactPaise,
        priority: d.priority,
        status: d.status,
        source: d.source,
        generatedAt: d.generatedAt.toISOString(),
      })),
    };
  }

  // Gather verified data for current & previous month
  const prevMonth = shiftMonth(month, -1);
  const curStart = new Date(`${month}-01T00:00:00.000Z`);
  const curEnd = new Date(curStart.getTime());
  curEnd.setUTCMonth(curEnd.getUTCMonth() + 1);
  const prevStart = new Date(`${prevMonth}-01T00:00:00.000Z`);

  const memberships = await groupMembers
    .find({ userId, status: "active" })
    .toArray();
  const userGroupIds = memberships.map((m) => m.groupId);

  const [
    curSummary,
    prevSummary,
    curSharedExps,
    prevSharedExps,
    curPersonalExps,
    prevPersonalExps,
    activeRecurring,
  ] = await Promise.all([
    getPersonalFinancialSummary(db, userId, month),
    getPersonalFinancialSummary(db, userId, prevMonth),
    expenses
      .find({
        status: "active",
        "participants.userId": userId,
        expenseDate: { $gte: curStart, $lt: curEnd },
      })
      .toArray(),
    expenses
      .find({
        status: "active",
        "participants.userId": userId,
        expenseDate: { $gte: prevStart, $lt: curStart },
      })
      .toArray(),
    personalExpenses
      .find({ userId, expenseDate: { $gte: curStart, $lt: curEnd } })
      .toArray(),
    personalExpenses
      .find({ userId, expenseDate: { $gte: prevStart, $lt: curStart } })
      .toArray(),
    userGroupIds.length > 0
      ? recurringExpenses
          .find({
            groupId: { $in: userGroupIds },
            isActive: true,
            isCancelled: { $ne: true },
          })
          .toArray()
      : Promise.resolve([]),
  ]);

  // Build category totals (current vs prev)
  const curCatMap = new Map<string, number>();
  const prevCatMap = new Map<string, number>();
  let overdueBillsCount = 0;
  let largestTransactionPaise = 0;
  let largestTransactionTitle: string | undefined;

  const now = new Date();
  for (const e of curSharedExps) {
    const share =
      e.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0;
    curCatMap.set(e.category, (curCatMap.get(e.category) ?? 0) + share);
    if (share > largestTransactionPaise) {
      largestTransactionPaise = share;
      largestTransactionTitle = e.title;
    }
    if (
      e.billStatus === "overdue" ||
      (e.billStatus &&
        e.billStatus !== "paid" &&
        e.dueDate &&
        e.dueDate < now)
    ) {
      overdueBillsCount++;
    }
  }
  for (const p of curPersonalExps) {
    curCatMap.set(p.category, (curCatMap.get(p.category) ?? 0) + p.amountPaise);
    if (p.amountPaise > largestTransactionPaise) {
      largestTransactionPaise = p.amountPaise;
      largestTransactionTitle = p.title;
    }
  }
  for (const e of prevSharedExps) {
    const share =
      e.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0;
    prevCatMap.set(e.category, (prevCatMap.get(e.category) ?? 0) + share);
  }
  for (const p of prevPersonalExps) {
    prevCatMap.set(p.category, (prevCatMap.get(p.category) ?? 0) + p.amountPaise);
  }

  const allCats = new Set([...curCatMap.keys(), ...prevCatMap.keys()]);
  const categoryTotals = Array.from(allCats).map((category) => ({
    category,
    currentPaise: curCatMap.get(category) ?? 0,
    prevPaise: prevCatMap.get(category) ?? 0,
  }));

  const upcomingRecurringPaise = activeRecurring.reduce((sum, r) => {
    const myShare =
      r.participants.find((p) => p.userId.equals(userId))?.sharePaise ?? 0;
    return sum + myShare;
  }, 0);

  const nonZeroTrendMonths = curSummary.trend6Months.filter(
    (t) => t.totalOutflowPaise > 0
  );
  const avgHistoricalOutflowPaise =
    nonZeroTrendMonths.length > 0
      ? Math.round(
          nonZeroTrendMonths.reduce((s, t) => s + t.totalOutflowPaise, 0) /
            nonZeroTrendMonths.length
        )
      : 0;

  const analysisInput: InsightsAnalysisInput = {
    month,
    receivedIncomePaise: curSummary.receivedIncomePaise,
    expectedIncomePaise: curSummary.expectedIncomePaise,
    prevReceivedIncomePaise: prevSummary.receivedIncomePaise,
    sharedExpenseSharePaise: curSummary.sharedExpenseSharePaise,
    personalExpensePaise: curSummary.personalExpensePaise,
    commitmentsPaise: curSummary.commitmentsPaise,
    rentSharePaise: curSummary.rentSharePaise,
    utilitiesSharePaise: curSummary.utilitiesSharePaise,
    groceriesSharePaise: curSummary.groceriesSharePaise,
    totalOutflowPaise: curSummary.totalOutflowPaise,
    prevTotalOutflowPaise: prevSummary.totalOutflowPaise,
    savingsEstimatePaise: curSummary.savingsEstimatePaise,
    savingsRatePercent: curSummary.savingsRatePercent,
    categoryTotals,
    budgets: curSummary.budgets,
    overdueBillsCount,
    upcomingRecurringCount: activeRecurring.length,
    upcomingRecurringPaise,
    largestTransactionPaise,
    largestTransactionTitle,
    historyMonthsCount: nonZeroTrendMonths.length,
    avgHistoricalOutflowPaise,
  };

  const { healthScore, healthBreakdown } =
    computeFinancialHealthScore(analysisInput);
  const predictions = computeFuturePredictions(analysisInput);
  const candidates = generateRuleBasedInsights(analysisInput);
  const aiResult = await enhanceInsightsWithAi(analysisInput, candidates);
  const isAiEnhanced = Boolean(aiResult);

  // Upsert snapshot
  await aiAnalysisSnapshots.updateOne(
    { userId, month },
    {
      $set: {
        healthScore,
        healthBreakdown,
        predictions,
        isAiEnhanced,
        metrics: {
          receivedIncomePaise: curSummary.receivedIncomePaise,
          totalOutflowPaise: curSummary.totalOutflowPaise,
          savingsEstimatePaise: curSummary.savingsEstimatePaise,
        },
        generatedAt: now,
      },
      $setOnInsert: { _id: new ObjectId(), userId, month },
    },
    { upsert: true }
  );

  // Upsert recommendations preserving existing user statuses (viewed/applied/dismissed)
  for (const c of candidates) {
    const aiOverride = aiResult?.enhancedExplanations?.[c.dedupeKey];
    await aiInsights.updateOne(
      { userId, month, dedupeKey: c.dedupeKey },
      {
        $set: {
          category: c.category,
          title: c.title,
          explanation: aiOverride?.explanation || c.explanation,
          supportingFigures: c.supportingFigures,
          whyGenerated: c.whyGenerated,
          suggestedAction: aiOverride?.suggestedAction || c.suggestedAction,
          ...(c.potentialImpactPaise !== undefined
            ? { potentialImpactPaise: c.potentialImpactPaise }
            : {}),
          priority: c.priority,
          source: aiOverride ? "ai" : "rule",
          generatedAt: now,
          updatedAt: now,
        },
        $setOnInsert: {
          _id: new ObjectId(),
          userId,
          month,
          dedupeKey: c.dedupeKey,
          status: "new",
        },
      },
      { upsert: true }
    );
  }

  const finalDocs = await aiInsights
    .find({ userId, month, status: { $ne: "dismissed" } })
    .sort({ priority: 1, generatedAt: -1 })
    .toArray();

  return {
    snapshot: {
      healthScore,
      healthBreakdown,
      predictions,
      isAiEnhanced,
      generatedAt: now.toISOString(),
    },
    summary: curSummary,
    recommendations: finalDocs.map((d) => ({
      id: d._id.toHexString(),
      category: d.category,
      title: d.title,
      explanation: d.explanation,
      supportingFigures: d.supportingFigures,
      whyGenerated: d.whyGenerated,
      suggestedAction: d.suggestedAction,
      potentialImpactPaise: d.potentialImpactPaise,
      priority: d.priority,
      status: d.status,
      source: d.source,
      generatedAt: d.generatedAt.toISOString(),
    })),
  };
}

export async function updateInsightStatus(
  db: Db,
  userId: ObjectId,
  insightIdStr: string,
  status: InsightStatus
) {
  const id = toObjectId(insightIdStr, "insightId");
  const { aiInsights } = getCollections(db);
  const existing = await aiInsights.findOne({ _id: id });
  if (!existing) throw new AuthError("Recommendation not found", 404);
  if (!existing.userId.equals(userId)) {
    throw new AuthError("Forbidden", 403);
  }
  await aiInsights.updateOne(
    { _id: id },
    { $set: { status, updatedAt: new Date() } }
  );
}
