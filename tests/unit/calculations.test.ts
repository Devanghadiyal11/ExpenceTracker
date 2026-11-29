import { describe, it, expect } from "vitest";
import {
  calculateEqualSplit,
  calculateExactOrUnequalSplit,
  calculatePercentageSplit,
  validateAndNormalizePayers,
} from "@/lib/calculations/split";
import {
  calculateMemberBalances,
  generateSettlementInstructions,
} from "@/lib/calculations/settlement";
import { rupeesToPaise, paiseToRupeesString } from "@/lib/utilities/money";

describe("Financial Calculation Engine", () => {
  it("1. One person pays for four people equally", () => {
    const total = rupeesToPaise(4000);
    const shares = calculateEqualSplit(total, ["devang", "amit", "rahul", "chirag"]);
    expect(shares.map((s) => s.sharePaise)).toEqual([100000, 100000, 100000, 100000]);

    const balances = calculateMemberBalances(
      [{ paidBy: [{ userId: "devang", amountPaise: total }], participants: shares }],
      []
    );
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.get("devang")).toBe(300000);
    expect(map.get("amit")).toBe(-100000);
    expect(map.get("rahul")).toBe(-100000);
    expect(map.get("chirag")).toBe(-100000);
    expect(balances.reduce((s, b) => s + b.netBalancePaise, 0)).toBe(0);
  });

  it("2. Different people pay different expenses (Manali Trip acceptance scenario)", () => {
    const members = ["devang", "amit", "rahul", "chirag"];
    const expenses = [
      {
        paidBy: [{ userId: "devang", amountPaise: rupeesToPaise(4000) }],
        participants: calculateEqualSplit(rupeesToPaise(4000), members),
      },
      {
        paidBy: [{ userId: "amit", amountPaise: rupeesToPaise(2000) }],
        participants: calculateEqualSplit(rupeesToPaise(2000), members),
      },
      {
        paidBy: [{ userId: "rahul", amountPaise: rupeesToPaise(1200) }],
        participants: calculateEqualSplit(rupeesToPaise(1200), members),
      },
      {
        paidBy: [{ userId: "chirag", amountPaise: rupeesToPaise(800) }],
        participants: calculateEqualSplit(rupeesToPaise(800), members),
      },
    ];

    const balances = calculateMemberBalances(expenses, []);
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.get("devang")).toBe(200000); // +2000
    expect(map.get("amit")).toBe(0); // settled
    expect(map.get("rahul")).toBe(-80000); // -800
    expect(map.get("chirag")).toBe(-120000); // -1200

    const instructions = generateSettlementInstructions(balances);
    expect(instructions).toEqual([
      { fromUserId: "chirag", toUserId: "devang", amountPaise: 120000, fromUserName: undefined, toUserName: undefined },
      { fromUserId: "rahul", toUserId: "devang", amountPaise: 80000, fromUserName: undefined, toUserName: undefined },
    ]);
  });

  it("3. One person pays the entire rent", () => {
    const rent = rupeesToPaise(24000);
    const shares = calculateEqualSplit(rent, ["u1", "u2", "u3"]);
    const balances = calculateMemberBalances(
      [{ paidBy: [{ userId: "u1", amountPaise: rent }], participants: shares }],
      []
    );
    const instructions = generateSettlementInstructions(balances);
    expect(instructions.length).toBe(2);
    expect(instructions.every((i) => i.toUserId === "u1" && i.amountPaise === 800000)).toBe(true);
  });

  it("4. Unequal expense splitting", () => {
    const total = rupeesToPaise(1000);
    const shares = calculateExactOrUnequalSplit(total, [
      { userId: "devang", sharePaise: rupeesToPaise(500) },
      { userId: "amit", sharePaise: rupeesToPaise(300) },
      { userId: "rahul", sharePaise: rupeesToPaise(200) },
    ]);
    expect(shares.reduce((s, x) => s + x.sharePaise, 0)).toBe(total);
    expect(() =>
      calculateExactOrUnequalSplit(total, [
        { userId: "devang", sharePaise: rupeesToPaise(500) },
        { userId: "amit", sharePaise: rupeesToPaise(300) },
      ])
    ).toThrow();
  });

  it("5. Percentage-based splitting", () => {
    const total = rupeesToPaise(1000);
    const shares = calculatePercentageSplit(total, [
      { userId: "devang", percentage: 50 },
      { userId: "amit", percentage: 30 },
      { userId: "rahul", percentage: 20 },
    ]);
    expect(shares.map((s) => s.sharePaise)).toEqual([50000, 30000, 20000]);
  });

  it("6. Exact amount splitting", () => {
    const total = rupeesToPaise("333.33");
    const shares = calculateExactOrUnequalSplit(total, [
      { userId: "a", sharePaise: 11111 },
      { userId: "b", sharePaise: 11111 },
      { userId: "c", sharePaise: 11111 },
    ]);
    expect(shares.reduce((s, x) => s + x.sharePaise, 0)).toBe(33333);
  });

  it("7. One person does not participate in an expense", () => {
    const total = rupeesToPaise(900);
    const shares = calculateEqualSplit(total, ["devang", "amit", "rahul"]); // chirag excluded
    const balances = calculateMemberBalances(
      [{ paidBy: [{ userId: "devang", amountPaise: total }], participants: shares }],
      [],
      undefined,
      ["devang", "amit", "rahul", "chirag"]
    );
    const chirag = balances.find((b) => b.userId === "chirag");
    expect(chirag?.totalSharePaise).toBe(0);
    expect(chirag?.netBalancePaise).toBe(0);
  });

  it("8. Multiple payers for one expense", () => {
    const total = rupeesToPaise(2000);
    const payers = validateAndNormalizePayers(total, [
      { userId: "devang", amountPaise: rupeesToPaise(1200) },
      { userId: "amit", amountPaise: rupeesToPaise(800) },
    ]);
    const shares = calculateEqualSplit(total, ["devang", "amit"]);
    const balances = calculateMemberBalances(
      [{ paidBy: payers, participants: shares }],
      []
    );
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.get("devang")).toBe(20000); // paid 1200, share 1000 => +200
    expect(map.get("amit")).toBe(-20000); // paid 800, share 1000 => -200
  });

  it("9. Partial settlement", () => {
    const members = ["devang", "rahul"];
    const exp = {
      paidBy: [{ userId: "devang", amountPaise: rupeesToPaise(1600) }],
      participants: calculateEqualSplit(rupeesToPaise(1600), members),
    };
    const balances = calculateMemberBalances(
      [exp],
      [
        {
          fromUserId: "rahul",
          toUserId: "devang",
          amountPaise: rupeesToPaise(300),
          status: "completed",
        },
      ]
    );
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.get("rahul")).toBe(-50000); // owes 500
    expect(map.get("devang")).toBe(50000); // receives 500
  });

  it("10. Complete settlement", () => {
    const members = ["devang", "rahul"];
    const exp = {
      paidBy: [{ userId: "devang", amountPaise: rupeesToPaise(1600) }],
      participants: calculateEqualSplit(rupeesToPaise(1600), members),
    };
    const balances = calculateMemberBalances(
      [exp],
      [
        {
          fromUserId: "rahul",
          toUserId: "devang",
          amountPaise: rupeesToPaise(800),
          status: "completed",
        },
      ]
    );
    expect(balances.every((b) => b.netBalancePaise === 0)).toBe(true);
    expect(generateSettlementInstructions(balances)).toEqual([]);
  });

  it("11. Multiple creditors and debtors with exact-match optimization", () => {
    const balances = [
      { userId: "c1", totalPaidPaise: 0, totalSharePaise: 0, settlementsPaidPaise: 0, settlementsReceivedPaise: 0, netBalancePaise: 50000 },
      { userId: "c2", totalPaidPaise: 0, totalSharePaise: 0, settlementsPaidPaise: 0, settlementsReceivedPaise: 0, netBalancePaise: 30000 },
      { userId: "d1", totalPaidPaise: 0, totalSharePaise: 0, settlementsPaidPaise: 0, settlementsReceivedPaise: 0, netBalancePaise: -30000 },
      { userId: "d2", totalPaidPaise: 0, totalSharePaise: 0, settlementsPaidPaise: 0, settlementsReceivedPaise: 0, netBalancePaise: -50000 },
    ];
    const instructions = generateSettlementInstructions(balances);
    // Exact matches mean only 2 transactions instead of 3!
    expect(instructions).toHaveLength(2);
    expect(instructions).toContainEqual({
      fromUserId: "d2",
      toUserId: "c1",
      amountPaise: 50000,
      fromUserName: undefined,
      toUserName: undefined,
    });
    expect(instructions).toContainEqual({
      fromUserId: "d1",
      toUserId: "c2",
      amountPaise: 30000,
      fromUserName: undefined,
      toUserName: undefined,
    });
  });

  it("12 & 13. Expense editing and deletion (deleted expenses ignored)", () => {
    const exp1 = {
      paidBy: [{ userId: "a", amountPaise: 100000 }],
      participants: calculateEqualSplit(100000, ["a", "b"]),
      status: "active",
    };
    const expDeleted = {
      paidBy: [{ userId: "b", amountPaise: 200000 }],
      participants: calculateEqualSplit(200000, ["a", "b"]),
      status: "deleted",
    };
    const balances = calculateMemberBalances([exp1, expDeleted], []);
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.get("a")).toBe(50000);
    expect(map.get("b")).toBe(-50000);
  });

  it("14. Refund handling (negative/reverse expense or cancelled settlement)", () => {
    // A cancelled settlement must not affect balances
    const exp = {
      paidBy: [{ userId: "a", amountPaise: 100000 }],
      participants: calculateEqualSplit(100000, ["a", "b"]),
    };
    const balances = calculateMemberBalances(
      [exp],
      [
        {
          fromUserId: "b",
          toUserId: "a",
          amountPaise: 50000,
          status: "cancelled",
        },
      ]
    );
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.get("a")).toBe(50000);
    expect(map.get("b")).toBe(-50000);
  });

  it("15. Direct expenses between two friends", () => {
    const expenses = [
      {
        paidBy: [{ userId: "devang", amountPaise: rupeesToPaise(500) }],
        participants: calculateEqualSplit(rupeesToPaise(500), ["devang", "amit"]),
      },
      {
        paidBy: [{ userId: "amit", amountPaise: rupeesToPaise(300) }],
        participants: calculateEqualSplit(rupeesToPaise(300), ["devang", "amit"]),
      },
      {
        paidBy: [{ userId: "devang", amountPaise: rupeesToPaise(200) }],
        participants: calculateEqualSplit(rupeesToPaise(200), ["devang", "amit"]),
      },
    ];
    const balances = calculateMemberBalances(expenses, []);
    const map = new Map(balances.map((b) => [b.userId, b.netBalancePaise]));
    // Total = 1000, share = 500 each. Devang paid 700 (+200), Amit paid 300 (-200).
    expect(map.get("devang")).toBe(20000);
    expect(map.get("amit")).toBe(-20000);
  });

  it("16. Member leaving a group preserves historical transactions", () => {
    const expenses = [
      {
        paidBy: [{ userId: "devang", amountPaise: 30000 }],
        participants: calculateEqualSplit(30000, ["devang", "amit", "removedUser"]),
      },
    ];
    const balances = calculateMemberBalances(expenses, []);
    expect(balances.find((b) => b.userId === "removedUser")?.netBalancePaise).toBe(-10000);
    expect(balances.reduce((s, b) => s + b.netBalancePaise, 0)).toBe(0);
  });

  it("17. Rounding differences (₹100 / 3 and percentage rounding)", () => {
    const equalShares = calculateEqualSplit(10000, ["u1", "u2", "u3"]);
    expect(equalShares.map((s) => s.sharePaise)).toEqual([3334, 3333, 3333]);
    expect(equalShares.reduce((s, x) => s + x.sharePaise, 0)).toBe(10000);

    const pctShares = calculatePercentageSplit(10000, [
      { userId: "u1", percentage: 33.33 },
      { userId: "u2", percentage: 33.33 },
      { userId: "u3", percentage: 33.34 },
    ]);
    expect(pctShares.reduce((s, x) => s + x.sharePaise, 0)).toBe(10000);
  });

  it("18. Money string parsing avoids floating-point drift", () => {
    expect(rupeesToPaise("19.99")).toBe(1999);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(paiseToRupeesString(1999)).toBe("19.99");
  });
});
