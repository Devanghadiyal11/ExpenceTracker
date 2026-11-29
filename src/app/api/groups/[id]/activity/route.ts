import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  listGroupActivity,
  listGroupDisputes,
} from "@/services/transparency.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const db = await getDb();
    const [activity, disputes] = await Promise.all([
      listGroupActivity(db, id, user.id),
      listGroupDisputes(db, id, user.id),
    ]);
    return NextResponse.json({ activity, disputes });
  } catch (error) {
    return handleApiError(error);
  }
}
