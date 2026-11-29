import crypto from "crypto";
import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { AuthError, revokeAllUserSessions, toSafeUser } from "@/lib/auth/session";
import { normalizeEmail, normalizeMobileNumber } from "@/lib/utilities/phone";
import { recordAuditLog } from "./audit.service";
import type { SafeUser } from "@/types";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

async function generateUniqueFriendId(db: Db): Promise<string> {
  const { users } = getCollections(db);
  for (let i = 0; i < 20; i++) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    const exists = await users.findOne(
      { friendId: candidate },
      { projection: { _id: 1 } }
    );
    if (!exists) return candidate;
  }
  throw new Error("Unable to allocate unique 6-digit Friend ID. Please retry.");
}

export async function registerUser(
  db: Db,
  input: {
    fullName: string;
    mobileNumber: string;
    email?: string;
    password: string;
  }
): Promise<SafeUser> {
  const normalizedMobile = normalizeMobileNumber(input.mobileNumber);
  if (!normalizedMobile) {
    throw new AuthError("Please enter a valid mobile number (e.g. 9876543210 or +919876543210)", 400);
  }

  const normalizedEmail = normalizeEmail(input.email);
  const { users } = getCollections(db);

  const existingMobile = await users.findOne({ normalizedMobile });
  if (existingMobile) {
    throw new AuthError("An account with this mobile number already exists", 409);
  }

  if (normalizedEmail) {
    const existingEmail = await users.findOne({ normalizedEmail });
    if (existingEmail) {
      throw new AuthError("An account with this email address already exists", 409);
    }
  }

  const passwordHash = await hashPassword(input.password);
  const friendId = await generateUniqueFriendId(db);
  const now = new Date();
  const userId = new ObjectId();

  const doc = {
    _id: userId,
    friendId,
    fullName: input.fullName.trim(),
    mobileNumber: input.mobileNumber.trim(),
    normalizedMobile,
    ...(normalizedEmail ? { email: normalizedEmail, normalizedEmail } : {}),
    passwordHash,
    role: "user" as const,
    isActive: true,
    failedLoginAttempts: 0,
    createdAt: now,
    updatedAt: now,
  };

  await users.insertOne(doc);
  await recordAuditLog(db, {
    actorId: userId,
    action: "USER_REGISTERED",
    entityType: "user",
    entityId: userId,
    newData: { fullName: doc.fullName, normalizedMobile },
  });

  return toSafeUser(doc);
}

export async function authenticateUser(
  db: Db,
  input: { mobileNumber: string; password: string }
): Promise<SafeUser> {
  const normalizedMobile = normalizeMobileNumber(input.mobileNumber);
  if (!normalizedMobile) {
    throw new AuthError("Invalid mobile number or password", 401);
  }

  const { users } = getCollections(db);
  const user = await users.findOne({ normalizedMobile });
  if (!user) {
    throw new AuthError("Invalid mobile number or password", 401);
  }

  if (!user.isActive) {
    throw new AuthError("Your account is deactivated. Please contact support or reactivate.", 403);
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw new AuthError(
      `Account temporarily locked due to too many failed attempts. Try again in ${minutesLeft} minute(s).`,
      429
    );
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    const lockedUntil =
      attempts >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCKOUT_DURATION_MS)
        : undefined;

    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          failedLoginAttempts: attempts,
          ...(lockedUntil ? { lockedUntil } : {}),
          updatedAt: new Date(),
        },
      }
    );

    throw new AuthError("Invalid mobile number or password", 401);
  }

  if (user.failedLoginAttempts > 0 || user.lockedUntil) {
    await users.updateOne(
      { _id: user._id },
      {
        $set: { failedLoginAttempts: 0, updatedAt: new Date() },
        $unset: { lockedUntil: "" },
      }
    );
  }

  return toSafeUser(user);
}

export async function updateUserProfile(
  db: Db,
  userId: ObjectId,
  input: { fullName: string; email?: string }
): Promise<SafeUser> {
  const { users } = getCollections(db);
  const normalizedEmail = normalizeEmail(input.email);

  if (normalizedEmail) {
    const existing = await users.findOne({
      normalizedEmail,
      _id: { $ne: userId },
    });
    if (existing) {
      throw new AuthError("This email address is already used by another account", 409);
    }
  }

  const updateOp = normalizedEmail
    ? {
        $set: {
          fullName: input.fullName.trim(),
          email: normalizedEmail,
          normalizedEmail,
          updatedAt: new Date(),
        },
      }
    : {
        $set: {
          fullName: input.fullName.trim(),
          updatedAt: new Date(),
        },
        $unset: { email: "" as const, normalizedEmail: "" as const },
      };

  const updated = await users.findOneAndUpdate({ _id: userId }, updateOp, {
    returnDocument: "after",
  });
  if (!updated) throw new AuthError("User not found", 404);
  return toSafeUser(updated);
}

export async function changeUserPassword(
  db: Db,
  userId: ObjectId,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const { users } = getCollections(db);
  const user = await users.findOne({ _id: userId });
  if (!user) throw new AuthError("User not found", 404);

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AuthError("Current password is incorrect", 400);
  }

  const newHash = await hashPassword(newPassword);
  await users.updateOne(
    { _id: userId },
    { $set: { passwordHash: newHash, updatedAt: new Date() } }
  );

  await recordAuditLog(db, {
    actorId: userId,
    action: "PASSWORD_CHANGED",
    entityType: "user",
    entityId: userId,
  });
}

export async function setUserActiveStatus(
  db: Db,
  userId: ObjectId,
  isActive: boolean
): Promise<void> {
  const { users } = getCollections(db);
  await users.updateOne(
    { _id: userId },
    { $set: { isActive, updatedAt: new Date() } }
  );
  if (!isActive) {
    await revokeAllUserSessions(userId);
  }
}

export async function findUserByFriendId(
  db: Db,
  friendId: string,
  currentUserId: ObjectId
) {
  const cleaned = friendId.trim();
  if (!/^\d{6}$/.test(cleaned)) {
    throw new AuthError("Friend ID must be a 6-digit number", 400);
  }

  const { users } = getCollections(db);
  const user = await users.findOne({ friendId: cleaned, isActive: true });
  if (!user) return null;
  if (user._id.equals(currentUserId)) {
    throw new AuthError("That is your own Friend ID", 400);
  }

  return {
    id: user._id.toHexString(),
    friendId: user.friendId,
    fullName: user.fullName,
    profileImage: user.profileImage,
  };
}

export async function searchUsers(
  db: Db,
  query: string,
  currentUserId: ObjectId
): Promise<{ id: string; friendId: string; fullName: string; mobileNumber: string; profileImage?: string }[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const { users } = getCollections(db);
  const normalized = normalizeMobileNumber(trimmed);

  const filter: Record<string, unknown> = {
    _id: { $ne: currentUserId },
    isActive: true,
    $or: [
      ...(/^\d{6}$/.test(trimmed) ? [{ friendId: trimmed }] : []),
      ...(normalized ? [{ normalizedMobile: normalized }] : []),
      { normalizedMobile: { $regex: trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
      { fullName: { $regex: trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
    ],
  };

  const docs = await users.find(filter).limit(15).toArray();
  return docs.map((u) => ({
    id: u._id.toHexString(),
    friendId: u.friendId,
    fullName: u.fullName,
    mobileNumber: u.normalizedMobile,
    profileImage: u.profileImage,
  }));
}
