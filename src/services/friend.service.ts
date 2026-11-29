import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import { normalizeMobileNumber } from "@/lib/utilities/phone";
import { createNotification } from "./notification.service";

export async function sendFriendRequest(
  db: Db,
  requesterId: ObjectId,
  target: { targetUserId?: string; friendId?: string; mobileNumber?: string }
) {
  const { users, friendships } = getCollections(db);

  let receiver = null;
  if (target.targetUserId && ObjectId.isValid(target.targetUserId)) {
    receiver = await users.findOne({ _id: new ObjectId(target.targetUserId), isActive: true });
  } else if (target.friendId) {
    const cleaned = target.friendId.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      throw new AuthError("Friend ID must be a 6-digit number", 400);
    }
    receiver = await users.findOne({ friendId: cleaned, isActive: true });
  } else if (target.mobileNumber) {
    const normalized = normalizeMobileNumber(target.mobileNumber);
    if (!normalized) {
      throw new AuthError("Invalid mobile number", 400);
    }
    receiver = await users.findOne({ normalizedMobile: normalized, isActive: true });
  }

  if (!receiver) {
    throw new AuthError("User not found with that Friend ID or mobile number", 404);
  }
  if (receiver._id.equals(requesterId)) {
    throw new AuthError("You cannot add yourself as a friend", 400);
  }

  const existing = await friendships.findOne({
    $or: [
      { requesterId, receiverId: receiver._id },
      { requesterId: receiver._id, receiverId: requesterId },
    ],
  });

  if (existing) {
    if (existing.status === "accepted") {
      throw new AuthError("You are already friends", 409);
    }
    if (existing.status === "pending") {
      throw new AuthError("A friend request is already pending", 409);
    }
    // Previously rejected -> allow re-sending by updating
    const now = new Date();
    await friendships.updateOne(
      { _id: existing._id },
      {
        $set: {
          requesterId,
          receiverId: receiver._id,
          status: "pending",
          updatedAt: now,
        },
      }
    );
    const requester = await users.findOne({ _id: requesterId });
    await createNotification(db, {
      userId: receiver._id,
      type: "friend_request",
      title: "New Friend Request",
      message: `${requester?.fullName || "Someone"} sent you a friend request.`,
      relatedEntityId: existing._id,
    });
    return { id: existing._id.toHexString(), status: "pending" };
  }

  const now = new Date();
  const id = new ObjectId();
  await friendships.insertOne({
    _id: id,
    requesterId,
    receiverId: receiver._id,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  });

  const requester = await users.findOne({ _id: requesterId });
  await createNotification(db, {
    userId: receiver._id,
    type: "friend_request",
    title: "New Friend Request",
    message: `${requester?.fullName || "Someone"} sent you a friend request.`,
    relatedEntityId: id,
  });

  return { id: id.toHexString(), status: "pending" };
}

export async function respondToFriendRequest(
  db: Db,
  currentUserId: ObjectId,
  friendshipId: ObjectId,
  action: "accept" | "reject"
) {
  const { friendships, users } = getCollections(db);
  const doc = await friendships.findOne({ _id: friendshipId });
  if (!doc) throw new AuthError("Friend request not found", 404);
  if (!doc.receiverId.equals(currentUserId)) {
    throw new AuthError("Only the recipient can respond to this request", 403);
  }
  if (doc.status !== "pending") {
    throw new AuthError("This friend request has already been processed", 400);
  }

  const newStatus = action === "accept" ? "accepted" : "rejected";
  await friendships.updateOne(
    { _id: friendshipId },
    { $set: { status: newStatus, updatedAt: new Date() } }
  );

  if (action === "accept") {
    const receiver = await users.findOne({ _id: currentUserId });
    await createNotification(db, {
      userId: doc.requesterId,
      type: "friend_accepted",
      title: "Friend Request Accepted",
      message: `${receiver?.fullName || "Your friend"} accepted your friend request.`,
      relatedEntityId: friendshipId,
    });
  }

  return { id: friendshipId.toHexString(), status: newStatus };
}

export async function removeFriend(
  db: Db,
  currentUserId: ObjectId,
  friendshipId: ObjectId
) {
  const { friendships } = getCollections(db);
  const doc = await friendships.findOne({ _id: friendshipId });
  if (!doc) throw new AuthError("Friendship not found", 404);
  if (!doc.requesterId.equals(currentUserId) && !doc.receiverId.equals(currentUserId)) {
    throw new AuthError("Not authorized to remove this friend", 403);
  }
  await friendships.deleteOne({ _id: friendshipId });
}

export async function listFriendsAndRequests(db: Db, currentUserId: ObjectId) {
  const { friendships, users } = getCollections(db);
  const docs = await friendships
    .find({
      $or: [{ requesterId: currentUserId }, { receiverId: currentUserId }],
    })
    .sort({ updatedAt: -1 })
    .toArray();

  const otherUserIds = docs.map((d) =>
    d.requesterId.equals(currentUserId) ? d.receiverId : d.requesterId
  );

  const userDocs = await users
    .find({ _id: { $in: otherUserIds } })
    .toArray();
  const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));

  const friends: {
    friendshipId: string;
    userId: string;
    friendId: string;
    fullName: string;
    mobileNumber: string;
    profileImage?: string;
  }[] = [];

  const incomingRequests: {
    friendshipId: string;
    userId: string;
    friendId: string;
    fullName: string;
    mobileNumber: string;
    profileImage?: string;
    createdAt: string;
  }[] = [];

  const outgoingRequests: {
    friendshipId: string;
    userId: string;
    friendId: string;
    fullName: string;
    mobileNumber: string;
    profileImage?: string;
    createdAt: string;
  }[] = [];

  for (const d of docs) {
    const isRequester = d.requesterId.equals(currentUserId);
    const otherId = isRequester ? d.receiverId : d.requesterId;
    const otherUser = userMap.get(otherId.toHexString());
    if (!otherUser) continue;

    if (d.status === "accepted") {
      friends.push({
        friendshipId: d._id.toHexString(),
        userId: otherUser._id.toHexString(),
        friendId: otherUser.friendId,
        fullName: otherUser.fullName,
        mobileNumber: otherUser.normalizedMobile,
        profileImage: otherUser.profileImage,
      });
    } else if (d.status === "pending") {
      if (isRequester) {
        outgoingRequests.push({
          friendshipId: d._id.toHexString(),
          userId: otherUser._id.toHexString(),
          friendId: otherUser.friendId,
          fullName: otherUser.fullName,
          mobileNumber: otherUser.normalizedMobile,
          profileImage: otherUser.profileImage,
          createdAt: d.createdAt.toISOString(),
        });
      } else {
        incomingRequests.push({
          friendshipId: d._id.toHexString(),
          userId: otherUser._id.toHexString(),
          friendId: otherUser.friendId,
          fullName: otherUser.fullName,
          mobileNumber: otherUser.normalizedMobile,
          profileImage: otherUser.profileImage,
          createdAt: d.createdAt.toISOString(),
        });
      }
    }
  }

  return { friends, incomingRequests, outgoingRequests };
}
