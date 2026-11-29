import { ObjectId, type Db } from "mongodb";
import { getCollections } from "@/lib/mongodb/client";
import { AuthError } from "@/lib/auth/session";
import type { GroupDoc, GroupMemberDoc } from "@/types";

export function toObjectId(id: string, label = "ID"): ObjectId {
  if (!ObjectId.isValid(id)) {
    throw new AuthError(`Invalid ${label}`, 400);
  }
  return new ObjectId(id);
}

export async function requireGroupMember(
  db: Db,
  groupIdStr: string,
  userIdStr: string
): Promise<{ group: GroupDoc; membership: GroupMemberDoc }> {
  const groupId = toObjectId(groupIdStr, "groupId");
  const userId = toObjectId(userIdStr, "userId");
  const { groups, groupMembers } = getCollections(db);

  const group = await groups.findOne({ _id: groupId });
  if (!group) {
    throw new AuthError("Group not found", 404);
  }

  const membership = await groupMembers.findOne({
    groupId,
    userId,
    status: "active",
  });
  if (!membership) {
    throw new AuthError("You do not have access to this group", 403);
  }

  return { group, membership };
}

export async function requireGroupAdmin(
  db: Db,
  groupIdStr: string,
  userIdStr: string
): Promise<{ group: GroupDoc; membership: GroupMemberDoc }> {
  const { group, membership } = await requireGroupMember(db, groupIdStr, userIdStr);
  if (membership.role !== "admin") {
    throw new AuthError("Only group admins can perform this action", 403);
  }
  return { group, membership };
}
