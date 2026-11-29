import type { GeneratedInsightCandidate, InsightsAnalysisInput } from "@/lib/calculations/insights";

export interface AiEnhancementResult {
  summaryText: string;
  enhancedExplanations: Record<string, { explanation: string; suggestedAction: string }>;
}

/**
 * Optional server-side AI provider abstraction (Gemini or OpenAI).
 * Sends ONLY anonymized numeric aggregates (never PII, names, mobile numbers, or DB IDs).
 * Returns null if AI_PROVIDER=none or if the external AI API fails/times out.
 */
export async function enhanceInsightsWithAi(
  metrics: InsightsAnalysisInput,
  candidates: GeneratedInsightCandidate[]
): Promise<AiEnhancementResult | null> {
  const provider = (process.env.AI_PROVIDER || "none").toLowerCase();
  if (provider === "none" || candidates.length === 0) return null;

  const anonymizedPayload = {
    month: metrics.month,
    receivedIncomeInr: Math.round(metrics.receivedIncomePaise / 100),
    expectedIncomeInr: Math.round(metrics.expectedIncomePaise / 100),
    sharedExpensesInr: Math.round(metrics.sharedExpenseSharePaise / 100),
    personalExpensesInr: Math.round(metrics.personalExpensePaise / 100),
    commitmentsInr: Math.round(metrics.commitmentsPaise / 100),
    savingsEstimateInr: Math.round(metrics.savingsEstimatePaise / 100),
    savingsRatePercent: metrics.savingsRatePercent,
    candidates: candidates.slice(0, 5).map((c) => ({
      key: c.dedupeKey,
      title: c.title,
      supportingFigures: c.supportingFigures,
    })),
  };

  const prompt = `You are a concise financial analysis engine. Given these verified INR metrics (no invented numbers allowed), return JSON with:
{"summaryText": "1-2 sentence overview", "enhancedExplanations": {"<key>": {"explanation": "...", "suggestedAction": "..."}}}
Metrics: ${JSON.stringify(anonymizedPayload)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    if (provider === "gemini" && process.env.GEMINI_API_KEY) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      return JSON.parse(text) as AiEnhancementResult;
    }

    if (provider === "openai" && process.env.OPENAI_API_KEY) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) return null;
      return JSON.parse(text) as AiEnhancementResult;
    }
  } catch {
    // Graceful fallback to deterministic rule-based insights
    return null;
  } finally {
    clearTimeout(timeout);
  }

  return null;
}
