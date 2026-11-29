import { ObjectId, type ClientSession, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";

export async function recordAuditLog(
  db: Db,
  params: {
    actorId: ObjectId;
    groupId?: ObjectId;
    action: string;
    entityType: string;
    entityId: ObjectId;
    previousData?: Record<string, unknown>;
    newData?: Record<string, unknown>;
  },
  session?: ClientSession
): Promise<void> {
  const { auditLogs } = getCollections(db);
  await auditLogs.insertOne(
    {
      _id: new ObjectId(),
      actorId: params.actorId,
      ...(params.groupId ? { groupId: params.groupId } : {}),
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      previousData: params.previousData,
      newData: params.newData,
      createdAt: new Date(),
    },
    { session }
  );
}
