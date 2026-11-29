import type { MemberBalance, SettlementInstruction } from "@/types";

export interface BalanceExpenseInput {
  paidBy: { userId: string; amountPaise: number }[];
  participants: { userId: string; sharePaise: number }[];
  status?: string;
}

export interface BalanceSettlementInput {
  fromUserId: string;
  toUserId: string;
  amountPaise: number;
  status: string;
}

/**
 * Calculates authoritative net balances from active expenses and completed settlements.
 * Formula: Net balance = Total paid - Total share + Settlements paid - Settlements received.
 * Sum of all member net balances is guaranteed to be 0.
 */
export function calculateMemberBalances(
  expenses: BalanceExpenseInput[],
  settlements: BalanceSettlementInput[],
  memberNames?: Map<string, string>,
  seedMemberIds?: string[]
): MemberBalance[] {
  const map = new Map<
    string,
    {
      totalPaidPaise: number;
      totalSharePaise: number;
      settlementsPaidPaise: number;
      settlementsReceivedPaise: number;
    }
  >();

  const ensureUser = (userId: string) => {
    let entry = map.get(userId);
    if (!entry) {
      entry = {
        totalPaidPaise: 0,
        totalSharePaise: 0,
        settlementsPaidPaise: 0,
        settlementsReceivedPaise: 0,
      };
      map.set(userId, entry);
    }
    return entry;
  };

  if (seedMemberIds) {
    for (const id of seedMemberIds) {
      ensureUser(id);
    }
  }

  for (const exp of expenses) {
    if (exp.status && exp.status !== "active") continue;
    for (const payer of exp.paidBy) {
      ensureUser(payer.userId).totalPaidPaise += payer.amountPaise;
    }
    for (const part of exp.participants) {
      ensureUser(part.userId).totalSharePaise += part.sharePaise;
    }
  }

  for (const s of settlements) {
    if (s.status !== "completed") continue;
    ensureUser(s.fromUserId).settlementsPaidPaise += s.amountPaise;
    ensureUser(s.toUserId).settlementsReceivedPaise += s.amountPaise;
  }

  const balances: MemberBalance[] = [];
  let sum = 0;

  for (const [userId, stats] of map.entries()) {
    const netBalancePaise =
      stats.totalPaidPaise -
      stats.totalSharePaise +
      stats.settlementsPaidPaise -
      stats.settlementsReceivedPaise;
    sum += netBalancePaise;
    balances.push({
      userId,
      fullName: memberNames?.get(userId),
      ...stats,
      netBalancePaise,
    });
  }

  if (sum !== 0) {
    throw new Error(`Balance invariant violated: sum of net balances is ${sum} paise, expected 0.`);
  }

  return balances.sort((a, b) => b.netBalancePaise - a.netBalancePaise);
}

/**
 * Generates deterministic, minimum-transaction-oriented "Who Pays Whom" settlement instructions.
 * Uses exact-amount matching first, then greedy largest-debtor to largest-creditor matching.
 */
export function generateSettlementInstructions(
  balances: MemberBalance[],
  memberNames?: Map<string, string>
): SettlementInstruction[] {
  const creditors: { userId: string; amount: number }[] = [];
  const debtors: { userId: string; amount: number }[] = [];

  for (const b of balances) {
    if (b.netBalancePaise > 0) {
      creditors.push({ userId: b.userId, amount: b.netBalancePaise });
    } else if (b.netBalancePaise < 0) {
      debtors.push({ userId: b.userId, amount: -b.netBalancePaise });
    }
  }

  const instructions: SettlementInstruction[] = [];

  const getName = (userId: string, fallback?: string) =>
    memberNames?.get(userId) ?? fallback;

  const findBalanceName = (userId: string) =>
    balances.find((b) => b.userId === userId)?.fullName;

  // Phase 1: Exact-match optimization (reduces total number of transactions)
  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  for (const d of debtors) {
    if (d.amount === 0) continue;
    const exactCreditor = creditors.find((c) => c.amount === d.amount);
    if (exactCreditor) {
      instructions.push({
        fromUserId: d.userId,
        fromUserName: getName(d.userId, findBalanceName(d.userId)),
        toUserId: exactCreditor.userId,
        toUserName: getName(exactCreditor.userId, findBalanceName(exactCreditor.userId)),
        amountPaise: d.amount,
      });
      d.amount = 0;
      exactCreditor.amount = 0;
    }
  }

  // Phase 2: Greedy largest-debtor to largest-creditor matching
  const activeCreditors = creditors
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  const activeDebtors = debtors
    .filter((d) => d.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  let ci = 0;
  let di = 0;

  while (ci < activeCreditors.length && di < activeDebtors.length) {
    const creditor = activeCreditors[ci];
    const debtor = activeDebtors[di];
    const transfer = Math.min(creditor.amount, debtor.amount);

    if (transfer > 0) {
      instructions.push({
        fromUserId: debtor.userId,
        fromUserName: getName(debtor.userId, findBalanceName(debtor.userId)),
        toUserId: creditor.userId,
        toUserName: getName(creditor.userId, findBalanceName(creditor.userId)),
        amountPaise: transfer,
      });
      creditor.amount -= transfer;
      debtor.amount -= transfer;
    }

    if (creditor.amount === 0) ci++;
    if (debtor.amount === 0) di++;
  }

  return instructions;
}
