import {
  MongoClient,
  type ClientSession,
  type Collection,
  type Db,
} from "mongodb";
import type {
  AiAnalysisSnapshotDoc,
  AiInsightDoc,
  AuditLogDoc,
  ExpenseCommentDoc,
  ExpenseDisputeDoc,
  ExpenseDoc,
  FriendshipDoc,
  GroupDoc,
  GroupMemberDoc,
  IncomeDoc,
  NotificationDoc,
  PersonalBudgetDoc,
  PersonalExpenseDoc,
  RecurringExpenseDoc,
  RecurringExpenseOccurrenceDoc,
  SecurityDepositDoc,
  SessionDoc,
  SettlementDoc,
  UserDoc,
} from "@/types";
import { ensureIndexes } from "./indexes";

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _mongoIndexesInitialized: boolean | undefined;
  var _testMongoClient: MongoClient | undefined;
  var _testMongoDb: Db | undefined;
}

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is not set. Please configure MongoDB Atlas in .env.local."
    );
  }
  return uri;
}

function getDbName(): string {
  return process.env.MONGODB_DB_NAME || "splitmate";
}

export function setTestDatabase(client: MongoClient, db: Db): void {
  global._testMongoClient = client;
  global._testMongoDb = db;
  global._mongoIndexesInitialized = false;
}

export function clearTestDatabase(): void {
  global._testMongoClient = undefined;
  global._testMongoDb = undefined;
  global._mongoIndexesInitialized = false;
}

export async function getMongoClient(): Promise<MongoClient> {
  if (global._testMongoClient) {
    return global._testMongoClient;
  }

  if (!global._mongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 8000,
    });
    global._mongoClientPromise = client.connect().catch((err) => {
      global._mongoClientPromise = undefined;
      throw err;
    });
  }

  return global._mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  if (global._testMongoDb) {
    if (!global._mongoIndexesInitialized) {
      await ensureIndexes(global._testMongoDb);
      global._mongoIndexesInitialized = true;
    }
    return global._testMongoDb;
  }

  const client = await getMongoClient();
  const db = client.db(getDbName());

  if (!global._mongoIndexesInitialized) {
    try {
      await ensureIndexes(db);
    } catch (err) {
      console.warn("[MongoDB] Index initialization warning:", err);
    }
    global._mongoIndexesInitialized = true;
  }

  return db;
}

/**
 * Runs an operation inside a MongoDB multi-document transaction.
 * Requires MongoDB Atlas (replica set) or a replica-set enabled MongoDB instance.
 */
export async function withTransaction<T>(
  fn: (session: ClientSession, db: Db) => Promise<T>
): Promise<T> {
  const client = await getMongoClient();
  const db = await getDb();
  const session = client.startSession();

  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session, db);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export interface SplitMateCollections {
  users: Collection<UserDoc>;
  sessions: Collection<SessionDoc>;
  friendships: Collection<FriendshipDoc>;
  groups: Collection<GroupDoc>;
  groupMembers: Collection<GroupMemberDoc>;
  expenses: Collection<ExpenseDoc>;
  settlements: Collection<SettlementDoc>;
  recurringExpenses: Collection<RecurringExpenseDoc>;
  recurringExpenseOccurrences: Collection<RecurringExpenseOccurrenceDoc>;
  securityDeposits: Collection<SecurityDepositDoc>;
  expenseComments: Collection<ExpenseCommentDoc>;
  expenseDisputes: Collection<ExpenseDisputeDoc>;
  notifications: Collection<NotificationDoc>;
  auditLogs: Collection<AuditLogDoc>;
  incomes: Collection<IncomeDoc>;
  personalExpenses: Collection<PersonalExpenseDoc>;
  personalBudgets: Collection<PersonalBudgetDoc>;
  aiInsights: Collection<AiInsightDoc>;
  aiAnalysisSnapshots: Collection<AiAnalysisSnapshotDoc>;
}

export function getCollections(db: Db): SplitMateCollections {
  return {
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    friendships: db.collection<FriendshipDoc>("friendships"),
    groups: db.collection<GroupDoc>("groups"),
    groupMembers: db.collection<GroupMemberDoc>("groupMembers"),
    expenses: db.collection<ExpenseDoc>("expenses"),
    settlements: db.collection<SettlementDoc>("settlements"),
    recurringExpenses: db.collection<RecurringExpenseDoc>("recurringExpenses"),
    recurringExpenseOccurrences: db.collection<RecurringExpenseOccurrenceDoc>(
      "recurringExpenseOccurrences"
    ),
    securityDeposits: db.collection<SecurityDepositDoc>("securityDeposits"),
    expenseComments: db.collection<ExpenseCommentDoc>("expenseComments"),
    expenseDisputes: db.collection<ExpenseDisputeDoc>("expenseDisputes"),
    notifications: db.collection<NotificationDoc>("notifications"),
    auditLogs: db.collection<AuditLogDoc>("auditLogs"),
    incomes: db.collection<IncomeDoc>("incomes"),
    personalExpenses: db.collection<PersonalExpenseDoc>("personalExpenses"),
    personalBudgets: db.collection<PersonalBudgetDoc>("personalBudgets"),
    aiInsights: db.collection<AiInsightDoc>("aiInsights"),
    aiAnalysisSnapshots: db.collection<AiAnalysisSnapshotDoc>(
      "aiAnalysisSnapshots"
    ),
  };
}
