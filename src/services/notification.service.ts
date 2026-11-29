import { ObjectId, type ClientSession, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import type { NotificationType } from "@/types";

export async function createNotification(
  db: Db,
  params: {
    userId: ObjectId;
    type: NotificationType;
    title: string;
    message: string;
    relatedEntityId?: ObjectId;
  },
  session?: ClientSession
): Promise<void> {
  const { notifications } = getCollections(db);
  await notifications.insertOne(
    {
      _id: new ObjectId(),
      userId: params.userId,
      type: params.type,
      title: params.title,
      message: params.message,
      relatedEntityId: params.relatedEntityId,
      isRead: false,
      createdAt: new Date(),
    },
    { session }
  );
}

export async function createNotificationsForUsers(
  db: Db,
  userIds: ObjectId[],
  actorId: ObjectId,
  params: {
    type: NotificationType;
    title: string;
    message: string;
    relatedEntityId?: ObjectId;
  },
  session?: ClientSession
): Promise<void> {
  const recipients = userIds.filter((id) => !id.equals(actorId));
  if (recipients.length === 0) return;

  const { notifications } = getCollections(db);
  const now = new Date();
  await notifications.insertMany(
    recipients.map((userId) => ({
      _id: new ObjectId(),
      userId,
      type: params.type,
      title: params.title,
      message: params.message,
      relatedEntityId: params.relatedEntityId,
      isRead: false,
      createdAt: now,
    })),
    { session }
  );
}

export async function listUserNotifications(db: Db, userId: ObjectId, limit = 50) {
  const { notifications } = getCollections(db);
  const docs = await notifications
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  const unreadCount = await notifications.countDocuments({ userId, isRead: false });

  return {
    items: docs.map((n) => ({
      id: n._id.toHexString(),
      type: n.type,
      title: n.title,
      message: n.message,
      relatedEntityId: n.relatedEntityId?.toHexString(),
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    })),
    unreadCount,
  };
}

export async function markNotificationRead(
  db: Db,
  userId: ObjectId,
  notificationId?: ObjectId
): Promise<void> {
  const { notifications } = getCollections(db);
  if (notificationId) {
    await notifications.updateOne(
      { _id: notificationId, userId },
      { $set: { isRead: true } }
    );
  } else {
    await notifications.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true } }
    );
  }
}
