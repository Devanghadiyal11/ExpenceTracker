import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  raiseExpenseDispute,
  resolveExpenseDispute,
} from "@/services/transparency.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const db = await getDb();
    const dispute = await raiseExpenseDispute(
      db,
      new ObjectId(user.id),
      id,
      body.reason || ""
    );
    return NextResponse.json({ dispute }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const db = await getDb();
    await resolveExpenseDispute(
      db,
      new ObjectId(user.id),
      body.disputeId,
      body.resolutionNote || "Resolved"
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
