import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { toObjectId } from "@/lib/permissions/access";
import {
  listUserNotifications,
  markNotificationRead,
} from "@/services/notification.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET() {
  try {
    const user = await requireAuth();
    const db = await getDb();
    const data = await listUserNotifications(db, new ObjectId(user.id));
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json().catch(() => ({}));
    const db = await getDb();

    await markNotificationRead(
      db,
      new ObjectId(user.id),
      body.id ? toObjectId(body.id, "notificationId") : undefined
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
