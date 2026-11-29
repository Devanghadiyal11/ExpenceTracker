import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { ObjectId } from "mongodb";
import { getCollections, getDb } from "@/lib/mongodb/client";
import type { SafeUser, UserDoc } from "@/types";

export const SESSION_COOKIE_NAME = "splitmate_session";
const SHORT_SESSION_MS = 24 * 60 * 60 * 1000; // 24 hours
const REMEMBER_SESSION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function hashSessionToken(token: string): string {
  const secret = process.env.SESSION_SECRET || "dev-fallback-session-secret-change-in-prod";
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

export function toSafeUser(user: UserDoc): SafeUser {
  return {
    id: user._id.toHexString(),
    friendId: user.friendId,
    fullName: user.fullName,
    mobileNumber: user.mobileNumber,
    normalizedMobile: user.normalizedMobile,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    profileImage: user.profileImage,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function createSession(
  userId: ObjectId,
  rememberMe = false
): Promise<{ rawToken: string; expiresAt: Date }> {
  const db = await getDb();
  const { sessions } = getCollections(db);

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const duration = rememberMe ? REMEMBER_SESSION_MS : SHORT_SESSION_MS;
  const expiresAt = new Date(now.getTime() + duration);

  let userAgent: string | undefined;
  let ipAddress: string | undefined;
  try {
    const hdrs = await headers();
    userAgent = hdrs.get("user-agent") ?? undefined;
    ipAddress = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
  } catch {
    // Called outside Next.js request context (e.g. unit tests)
  }

  await sessions.insertOne({
    _id: new ObjectId(),
    userId,
    tokenHash,
    rememberMe,
    expiresAt,
    createdAt: now,
    userAgent,
    ipAddress,
  });

  return { rawToken, expiresAt };
}

export async function setSessionCookie(
  rawToken: string,
  expiresAt: Date
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  let rawToken: string | undefined;
  try {
    const cookieStore = await cookies();
    rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  } catch {
    return null;
  }

  if (!rawToken) return null;

  const db = await getDb();
  const { sessions } = getCollections(db);
  const tokenHash = hashSessionToken(rawToken);

  const joined = await sessions
    .aggregate<{ user: UserDoc }>([
      {
        $match: {
          tokenHash,
          expiresAt: { $gt: new Date() },
        },
      },
      { $limit: 1 },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      { $match: { "user.isActive": true } },
      { $project: { _id: 0, user: 1 } },
    ])
    .toArray();

  const user = joined[0]?.user;
  if (!user) return null;

  return toSafeUser(user);
}

export async function requireAuth(): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Authentication required", 401);
  }
  return user;
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const db = await getDb();
    const { sessions } = getCollections(db);
    await sessions.deleteOne({ tokenHash: hashSessionToken(rawToken) });
  }
  await clearSessionCookie();
}

export async function revokeAllUserSessions(userId: ObjectId): Promise<void> {
  const db = await getDb();
  const { sessions } = getCollections(db);
  await sessions.deleteMany({ userId });
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}
