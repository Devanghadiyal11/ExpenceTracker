import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MongoClient, ObjectId } from "mongodb";
import {
  setTestDatabase,
  clearTestDatabase,
  getCollections,
} from "@/lib/mongodb/client";
import {
  registerUser,
  authenticateUser,
  findUserByFriendId,
} from "@/services/user.service";
import {
  sendFriendRequest,
  respondToFriendRequest,
  listFriendsAndRequests,
} from "@/services/friend.service";
import {
  createGroup,
  removeGroupMember,
  respondToGroupInvitation,
} from "@/services/group.service";
import {
  createExpense,
  listUserExpenses,
  recordBillPayment,
} from "@/services/expense.service";
import {
  getGroupBalancesAndInstructions,
  getDirectFriendBalance,
} from "@/services/balance.service";
import { recordSettlement } from "@/services/settlement.service";
import {
  createRecurringExpense,
  processDueRecurringExpenses,
} from "@/services/recurring.service";
import {
  createSecurityDeposit,
  recordDepositRefund,
  listGroupDeposits,
} from "@/services/deposit.service";
import {
  listGroupActivity,
  raiseExpenseDispute,
  resolveExpenseDispute,
} from "@/services/transparency.service";
import {
  createIncome,
  updateIncome,
  listUserIncomes,
  getSharedHouseholdIncomes,
  createPersonalExpense,
  upsertPersonalBudget,
  getPersonalFinancialSummary,
} from "@/services/finance.service";
import {
  getOrGenerateSmartInsights,
  updateInsightStatus,
} from "@/services/insights.service";

let replSet: MongoMemoryReplSet;
let client: MongoClient;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  client = await MongoClient.connect(replSet.getUri());
  const db = client.db("splitmate_test");
  setTestDatabase(client, db);
});

afterAll(async () => {
  clearTestDatabase();
  if (client) await client.close();
  if (replSet) await replSet.stop();
});

describe("SplitMate End-to-End Acceptance Tests (Temporary Plans + Rent & Monthly)", () => {
  it("verifies 6-digit Friend ID, Temporary Plans with invite acceptance & archiving, and Rent & Monthly with recurring bills, bill payments, security deposits, and disputes", async () => {
    const db = client.db("splitmate_test");

    // 1. Register users & verify unique 6-digit Friend IDs
    const devang = await registerUser(db, {
      fullName: "Devang",
      mobileNumber: "9876543210",
      password: "Password123",
    });
    const amit = await registerUser(db, {
      fullName: "Amit",
      mobileNumber: "9876543211",
      password: "Password123",
    });
    const rahul = await registerUser(db, {
      fullName: "Rahul",
      mobileNumber: "9876543212",
      password: "Password123",
    });
    const chirag = await registerUser(db, {
      fullName: "Chirag",
      mobileNumber: "9876543213",
      password: "Password123",
    });
    const outsider = await registerUser(db, {
      fullName: "Outsider",
      mobileNumber: "9876543299",
      password: "Password123",
    });

    expect(devang.friendId).toMatch(/^\d{6}$/);
    expect(amit.friendId).toMatch(/^\d{6}$/);

    const devangOid = new ObjectId(devang.id);
    const amitOid = new ObjectId(amit.id);
    const rahulOid = new ObjectId(rahul.id);
    const chiragOid = new ObjectId(chirag.id);

    // Lookup by exact 6-digit Friend ID
    const foundAmit = await findUserByFriendId(db, amit.friendId, devangOid);
    expect(foundAmit?.id).toBe(amit.id);

    // Login check
    const loggedIn = await authenticateUser(db, {
      mobileNumber: "9876543210",
      password: "Password123",
    });
    expect(loggedIn.id).toBe(devang.id);

    // Add friends using 6-digit Friend ID
    const req1 = await sendFriendRequest(db, devangOid, {
      friendId: amit.friendId,
    });
    await respondToFriendRequest(db, amitOid, new ObjectId(req1.id), "accept");
    const friendList = await listFriendsAndRequests(db, devangOid);
    expect(friendList.friends).toHaveLength(1);

    // =====================================================
    // MODULE 1: TEMPORARY PLANS (Manali Trip)
    // =====================================================
    const plan = await createGroup(devangOid, {
      moduleType: "TEMPORARY",
      name: "Manali Trip",
      groupType: "trip",
      location: "Manali",
      currency: "INR",
      inviteFriendIds: [amit.friendId, rahul.friendId, chirag.friendId],
    });

    // Invited members cannot access group before accepting
    await expect(
      getGroupBalancesAndInstructions(db, plan.id, amit.id)
    ).rejects.toThrow(/access/i);

    // Accept invitations
    await respondToGroupInvitation(db, plan.id, amitOid, "accept");
    await respondToGroupInvitation(db, plan.id, rahulOid, "accept");
    await respondToGroupInvitation(db, plan.id, chiragOid, "accept");

    const allMembers = [
      { userId: devang.id },
      { userId: amit.id },
      { userId: rahul.id },
      { userId: chirag.id },
    ];

    await createExpense(devangOid, {
      groupId: plan.id,
      title: "Hotel Stay",
      category: "Accommodation",
      totalAmountRupees: 4000,
      splitType: "equal",
      paidBy: [{ userId: devang.id, amountRupees: 4000 }],
      participants: allMembers,
    });
    await createExpense(amitOid, {
      groupId: plan.id,
      title: "Petrol",
      category: "Petrol",
      totalAmountRupees: 2000,
      splitType: "equal",
      paidBy: [{ userId: amit.id, amountRupees: 2000 }],
      participants: allMembers,
    });
    await createExpense(rahulOid, {
      groupId: plan.id,
      title: "Dinner",
      category: "Food",
      totalAmountRupees: 1200,
      splitType: "equal",
      paidBy: [{ userId: rahul.id, amountRupees: 1200 }],
      participants: allMembers,
    });
    await createExpense(chiragOid, {
      groupId: plan.id,
      title: "Snacks",
      category: "Food",
      totalAmountRupees: 800,
      splitType: "equal",
      paidBy: [{ userId: chirag.id, amountRupees: 800 }],
      participants: allMembers,
    });

    const planSummary = await getGroupBalancesAndInstructions(
      db,
      plan.id,
      devang.id
    );
    expect(planSummary.totalGroupExpensePaise).toBe(800000);
    expect(planSummary.instructions).toHaveLength(2);

    // Partial & full settlement
    await recordSettlement(rahulOid, {
      groupId: plan.id,
      fromUserId: rahul.id,
      toUserId: devang.id,
      amountRupees: 300,
      paymentMethod: "upi",
      status: "completed",
    });
    await recordSettlement(rahulOid, {
      groupId: plan.id,
      fromUserId: rahul.id,
      toUserId: devang.id,
      amountRupees: 500,
      paymentMethod: "upi",
      status: "completed",
    });

    // Archive plan & verify records remain viewable
    const { groups } = getCollections(db);
    await groups.updateOne(
      { _id: new ObjectId(plan.id) },
      { $set: { status: "archived" } }
    );
    const archivedExpenses = await listUserExpenses(db, devangOid, {
      groupId: plan.id,
    });
    expect(archivedExpenses).toHaveLength(4);

    // Outsider denied
    await expect(
      getGroupBalancesAndInstructions(db, plan.id, outsider.id)
    ).rejects.toThrow(/access/i);

    // =====================================================
    // MODULE 2: RENT & MONTHLY EXPENSES (Our Room – Rajkot)
    // =====================================================
    const household = await createGroup(devangOid, {
      moduleType: "MONTHLY",
      name: "Our Room – Rajkot",
      address: "Kalawad Road, Rajkot",
      groupType: "rent",
      monthlyStartDay: 1,
      defaultRentRupees: 8000,
      currency: "INR",
      inviteFriendIds: [amit.friendId],
    });

    await respondToGroupInvitation(db, household.id, amitOid, "accept");

    // Recurring monthly rent
    const pastDate = new Date(Date.now() - 60_000).toISOString();
    await createRecurringExpense(devangOid, {
      groupId: household.id,
      title: "Room Rent",
      category: "Room Rent",
      amountRupees: 8000,
      frequency: "monthly",
      startDate: pastDate,
      splitType: "equal",
      paidBy: [{ userId: devang.id, amountRupees: 8000 }],
      participants: [{ userId: devang.id }, { userId: amit.id }],
    });

    const cron1 = await processDueRecurringExpenses();
    expect(cron1.processedCount).toBe(1);
    const cron2 = await processDueRecurringExpenses();
    expect(cron2.processedCount).toBe(0); // No duplicate recurring bills!

    // Add Electricity bill & record partial external bill payment
    const elecExp = await createExpense(devangOid, {
      groupId: household.id,
      title: "Electricity Bill",
      category: "Electricity",
      totalAmountRupees: 1500,
      billStatus: "pending",
      splitType: "equal",
      paidBy: [{ userId: devang.id, amountRupees: 1500 }],
      participants: [{ userId: devang.id }, { userId: amit.id }],
    });

    const bp1 = await recordBillPayment(devangOid, elecExp.id, {
      amountRupees: 500,
      paymentMethod: "upi",
    });
    expect(bp1.billStatus).toBe("partially_paid");

    const bp2 = await recordBillPayment(devangOid, elecExp.id, {
      amountRupees: 1000,
      paymentMethod: "upi",
    });
    expect(bp2.billStatus).toBe("paid");

    // Security Deposit & Refund
    const dep = await createSecurityDeposit(devangOid, {
      groupId: household.id,
      totalAmountRupees: 20000,
      paidDate: new Date().toISOString(),
      contributions: [
        { userId: devang.id, amountRupees: 10000 },
        { userId: amit.id, amountRupees: 10000 },
      ],
    });
    const refRes = await recordDepositRefund(devangOid, dep.id, {
      deductionsRupees: 2000,
      deductionNotes: "Painting charges",
      refundDistributions: [
        { userId: devang.id, amountRupees: 9000 },
        { userId: amit.id, amountRupees: 9000 },
      ],
    });
    expect(refRes.status).toBe("refunded");

    // Dispute & Activity Feed
    const dispute = await raiseExpenseDispute(
      db,
      amitOid,
      elecExp.id,
      "Meter reading seems high"
    );
    await resolveExpenseDispute(
      db,
      devangOid,
      dispute.id,
      "Verified with PGVCL receipt"
    );

    const activity = await listGroupActivity(db, household.id, devang.id);
    expect(activity.length).toBeGreaterThanOrEqual(4);

    // Remove roommate & verify historical expenses + deposit remain
    await removeGroupMember(db, household.id, devang.id, amit.id);
    const depositsAfterLeave = await listGroupDeposits(
      db,
      household.id,
      devang.id
    );
    expect(depositsAfterLeave).toHaveLength(1);

    // Direct 1-on-1 friend expense
    await createExpense(devangOid, {
      title: "Coffee",
      category: "Food",
      totalAmountRupees: 400,
      splitType: "equal",
      paidBy: [{ userId: devang.id, amountRupees: 400 }],
      participants: [{ userId: devang.id }, { userId: amit.id }],
    });
    const directBal = await getDirectFriendBalance(db, devangOid, amit.id);
    expect(directBal.myNetBalancePaise).toBe(20000);

    // =====================================================
    // MODULE 3: INCOME, PRIVACY, BUDGETS & PERSONAL FINANCE
    // =====================================================
    const ym = new Date().toISOString().slice(0, 7);
    const todayIso = new Date().toISOString().slice(0, 10);

    // Private salary (must NEVER be exposed to household members)
    const salaryRec = await createIncome(db, amitOid, {
      sourceName: "Software Salary",
      category: "salary",
      amountRupees: 50000,
      frequency: "monthly",
      status: "received",
      expectedDate: todayIso,
      receivedDate: todayIso,
      visibility: "private",
    });

    // Re-add Amit as active before sharing income with household
    await db.collection("groupMembers").updateOne(
      { groupId: new ObjectId(household.id), userId: amitOid },
      { $set: { status: "active" } }
    );

    // Shared freelance income (explicitly shared with household)
    await createIncome(db, amitOid, {
      sourceName: "Freelance Bonus",
      category: "freelance",
      amountRupees: 10000,
      frequency: "one_time",
      status: "received",
      expectedDate: todayIso,
      receivedDate: todayIso,
      visibility: "shared",
      sharedWithGroupIds: [household.id],
    });

    const sharedInHousehold = await getSharedHouseholdIncomes(
      db,
      household.id,
      devang.id,
      ym
    );
    expect(sharedInHousehold).toHaveLength(1);
    // Devang (group admin) sees ONLY Amit's 10,000 shared freelance income, NEVER his 50,000 private salary!
    expect(sharedInHousehold[0].totalSharedIncomePaise).toBe(1000000);

    // Historical salary preservation: updating salary for a future month keeps original record intact
    await updateIncome(db, amitOid, salaryRec.id, {
      amountRupees: 60000,
      expectedDate: "2027-01-05",
      preserveHistory: true,
    });
    const amitAllIncomes = await listUserIncomes(db, amitOid);
    expect(amitAllIncomes.some((i) => i.amountPaise === 5000000)).toBe(true);
    expect(amitAllIncomes.some((i) => i.amountPaise === 6000000)).toBe(true);

    // Personal expense + commitment + budget warning
    await createPersonalExpense(db, amitOid, {
      title: "Personal Shopping",
      category: "Personal",
      amountRupees: 3000,
      expenseDate: todayIso,
      isCommitment: false,
    });
    await createPersonalExpense(db, amitOid, {
      title: "Mutual Fund SIP",
      category: "Investment",
      amountRupees: 5000,
      expenseDate: todayIso,
      isCommitment: true,
    });
    await upsertPersonalBudget(db, amitOid, {
      month: ym,
      category: "Personal",
      limitRupees: 2000,
    });

    const amitSummary = await getPersonalFinancialSummary(db, amitOid, ym);
    expect(amitSummary.receivedIncomePaise).toBe(6000000); // 50k + 10k
    expect(amitSummary.personalExpensePaise).toBe(300000);
    expect(amitSummary.commitmentsPaise).toBe(500000);
    expect(amitSummary.budgets[0].exceeded).toBe(true);
    expect(amitSummary.savingsRatePercent).not.toBeNull();

    // Zero-income division guard
    const zeroSummary = await getPersonalFinancialSummary(db, outsider.id ? new ObjectId(outsider.id) : devangOid, ym);
    expect(zeroSummary.savingsRatePercent).toBeNull();

    // =====================================================
    // MODULE 4: SMART INSIGHTS (CACHING, DEDUP & DISMISS)
    // =====================================================
    const insights1 = await getOrGenerateSmartInsights(db, amitOid, ym, true);
    expect(insights1.snapshot.healthScore).toBeGreaterThan(0);
    expect(insights1.recommendations.length).toBeGreaterThan(0);

    // Dismiss one recommendation and re-run refresh -> dismissed one stays dismissed & no duplicates created!
    const firstRecId = insights1.recommendations[0].id;
    await updateInsightStatus(db, amitOid, firstRecId, "dismissed");
    const insights2 = await getOrGenerateSmartInsights(db, amitOid, ym, true);
    expect(insights2.recommendations.some((r) => r.id === firstRecId)).toBe(false);
  });
});
