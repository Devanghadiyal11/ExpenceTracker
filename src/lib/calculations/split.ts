import type { SplitType } from "@/types";

export interface SplitParticipantInput {
  userId: string;
  sharePaise?: number;
  percentage?: number;
}

export interface ComputedSplitShare {
  userId: string;
  sharePaise: number;
  percentage?: number;
}

export interface ComputedPayerShare {
  userId: string;
  amountPaise: number;
}

/**
 * Validates that payer contributions are positive integers and sum exactly to totalAmountPaise.
 */
export function validateAndNormalizePayers(
  totalAmountPaise: number,
  paidBy: ComputedPayerShare[]
): ComputedPayerShare[] {
  if (!Number.isInteger(totalAmountPaise) || totalAmountPaise <= 0) {
    throw new Error("Total expense amount must be a positive integer in paise.");
  }
  if (!paidBy || paidBy.length === 0) {
    throw new Error("At least one payer is required.");
  }

  const merged = new Map<string, number>();
  for (const payer of paidBy) {
    if (!payer.userId) {
      throw new Error("Payer userId is required.");
    }
    if (!Number.isInteger(payer.amountPaise) || payer.amountPaise <= 0) {
      throw new Error("Each payer contribution must be a positive integer in paise.");
    }
    merged.set(payer.userId, (merged.get(payer.userId) ?? 0) + payer.amountPaise);
  }

  const result: ComputedPayerShare[] = Array.from(merged.entries()).map(
    ([userId, amountPaise]) => ({ userId, amountPaise })
  );

  const sum = result.reduce((acc, p) => acc + p.amountPaise, 0);
  if (sum !== totalAmountPaise) {
    throw new Error(
      `Payer contributions (${sum} paise) must equal total expense (${totalAmountPaise} paise).`
    );
  }

  return result;
}

/**
 * Equal split using deterministic integer division.
 * Remainder paise are distributed +1 to the first `remainder` participants.
 */
export function calculateEqualSplit(
  totalAmountPaise: number,
  participantIds: string[]
): ComputedSplitShare[] {
  if (!Number.isInteger(totalAmountPaise) || totalAmountPaise <= 0) {
    throw new Error("Total expense amount must be a positive integer in paise.");
  }
  const uniqueIds = Array.from(new Set(participantIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error("At least one participant is required.");
  }

  const count = uniqueIds.length;
  const baseShare = Math.floor(totalAmountPaise / count);
  const remainder = totalAmountPaise % count;

  return uniqueIds.map((userId, index) => ({
    userId,
    sharePaise: baseShare + (index < remainder ? 1 : 0),
  }));
}

/**
 * Unequal or Exact amount split. Validates non-negative integer paise summing to totalAmountPaise.
 */
export function calculateExactOrUnequalSplit(
  totalAmountPaise: number,
  participants: SplitParticipantInput[]
): ComputedSplitShare[] {
  if (!Number.isInteger(totalAmountPaise) || totalAmountPaise <= 0) {
    throw new Error("Total expense amount must be a positive integer in paise.");
  }
  if (!participants || participants.length === 0) {
    throw new Error("At least one participant is required.");
  }

  const seen = new Set<string>();
  const result: ComputedSplitShare[] = [];
  let sum = 0;

  for (const p of participants) {
    if (!p.userId) {
      throw new Error("Participant userId is required.");
    }
    if (seen.has(p.userId)) {
      throw new Error(`Duplicate participant: ${p.userId}`);
    }
    seen.add(p.userId);

    const sharePaise = p.sharePaise ?? 0;
    if (!Number.isInteger(sharePaise) || sharePaise < 0) {
      throw new Error("Participant share must be a non-negative integer in paise.");
    }
    sum += sharePaise;
    result.push({ userId: p.userId, sharePaise });
  }

  if (sum !== totalAmountPaise) {
    throw new Error(
      `Participant shares (${sum} paise) must equal total expense (${totalAmountPaise} paise).`
    );
  }

  return result;
}

/**
 * Percentage split using basis points (100% = 10000 bps) and Hamilton largest-remainder rounding
 * so the integer paise shares always sum to totalAmountPaise.
 */
export function calculatePercentageSplit(
  totalAmountPaise: number,
  participants: SplitParticipantInput[]
): ComputedSplitShare[] {
  if (!Number.isInteger(totalAmountPaise) || totalAmountPaise <= 0) {
    throw new Error("Total expense amount must be a positive integer in paise.");
  }
  if (!participants || participants.length === 0) {
    throw new Error("At least one participant is required.");
  }

  const seen = new Set<string>();
  const bpsList: { userId: string; percentage: number; bps: number }[] = [];
  let totalBps = 0;

  for (const p of participants) {
    if (!p.userId) {
      throw new Error("Participant userId is required.");
    }
    if (seen.has(p.userId)) {
      throw new Error(`Duplicate participant: ${p.userId}`);
    }
    seen.add(p.userId);

    const pct = p.percentage ?? 0;
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw new Error("Percentage must be between 0 and 100.");
    }
    const bps = Math.round(pct * 100);
    totalBps += bps;
    bpsList.push({ userId: p.userId, percentage: pct, bps });
  }

  if (totalBps !== 10000) {
    throw new Error(`Percentages must sum to 100% (currently ${(totalBps / 100).toFixed(2)}%).`);
  }

  // Integer floor + largest remainder
  const computed = bpsList.map((item, idx) => {
    const numerator = totalAmountPaise * item.bps;
    const floorShare = Math.floor(numerator / 10000);
    const remainder = numerator % 10000;
    return {
      idx,
      userId: item.userId,
      percentage: item.percentage,
      sharePaise: floorShare,
      remainder,
    };
  });

  const allocated = computed.reduce((acc, c) => acc + c.sharePaise, 0);
  const remaining = totalAmountPaise - allocated;

  const byRemainder = [...computed].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.idx - b.idx;
  });

  for (let i = 0; i < remaining; i++) {
    byRemainder[i].sharePaise += 1;
  }

  return computed.map((c) => ({
    userId: c.userId,
    sharePaise: c.sharePaise,
    percentage: c.percentage,
  }));
}

/**
 * Dispatches to the appropriate split calculator based on splitType.
 */
export function computeExpenseShares(
  splitType: SplitType,
  totalAmountPaise: number,
  participants: SplitParticipantInput[]
): ComputedSplitShare[] {
  switch (splitType) {
    case "equal":
      return calculateEqualSplit(
        totalAmountPaise,
        participants.map((p) => p.userId)
      );
    case "unequal":
    case "exact":
      return calculateExactOrUnequalSplit(totalAmountPaise, participants);
    case "percentage":
      return calculatePercentageSplit(totalAmountPaise, participants);
    default:
      throw new Error(`Unsupported split type: ${String(splitType)}`);
  }
}
