import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollections, getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  listFriendsAndRequests,
  sendFriendRequest,
} from "@/services/friend.service";
import { calculateMemberBalances } from "@/lib/calculations/settlement";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const userId = new ObjectId(user.id);
    const { searchParams } = new URL(request.url);
    const includeBalances = searchParams.get("includeDirectBalances") === "true";

    const db = await getDb();
    const data = await listFriendsAndRequests(db, userId);

    if (!includeBalances) {
      return NextResponse.json(data);
    }

    // Fast direct-only balance calculation (avoids scanning all group expenses)
    const { expenses, settlements } = getCollections(db);
    const [directExps, directSetts] = await Promise.all([
      expenses
        .find({
          groupId: { $exists: false },
          status: "active",
          $or: [{ "paidBy.userId": userId }, { "participants.userId": userId }],
        })
        .toArray(),
      settlements
        .find({
          groupId: { $exists: false },
          status: "completed",
          $or: [{ fromUserId: userId }, { toUserId: userId }],
        })
        .toArray(),
    ]);

    const directBalances: Record<string, number> = {};
    for (const f of data.friends) {
      const fOid = new ObjectId(f.userId);
      const fExps = directExps.filter(
        (e) =>
          e.paidBy.some((p) => p.userId.equals(fOid)) ||
          e.participants.some((p) => p.userId.equals(fOid))
      );
      const fSetts = directSetts.filter(
        (s) => s.fromUserId.equals(fOid) || s.toUserId.equals(fOid)
      );
      if (fExps.length === 0 && fSetts.length === 0) {
        directBalances[f.userId] = 0;
        continue;
      }
      const bals = calculateMemberBalances(
        fExps.map((e) => ({
          paidBy: e.paidBy.map((p) => ({
            userId: p.userId.toHexString(),
            amountPaise: p.amountPaise,
          })),
          participants: e.participants.map((p) => ({
            userId: p.userId.toHexString(),
            sharePaise: p.sharePaise,
          })),
          status: e.status,
        })),
        fSetts.map((s) => ({
          fromUserId: s.fromUserId.toHexString(),
          toUserId: s.toUserId.toHexString(),
          amountPaise: s.amountPaise,
          status: s.status,
        })),
        undefined,
        [user.id, f.userId]
      );
      directBalances[f.userId] =
        bals.find((b) => b.userId === user.id)?.netBalancePaise ?? 0;
    }

    return NextResponse.json({ ...data, directBalances });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const db = await getDb();
    const result = await sendFriendRequest(db, new ObjectId(user.id), {
      targetUserId: body.targetUserId,
      friendId: body.friendId,
      mobileNumber: body.mobileNumber,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
