import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  createSecurityDeposit,
  deleteSecurityDeposit,
  listGroupDeposits,
  recordDepositRefund,
} from "@/services/deposit.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const groupId = searchParams.get("groupId") || "";
    const db = await getDb();
    const deposits = await listGroupDeposits(db, groupId, user.id);
    return NextResponse.json({ deposits });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const deposit = await createSecurityDeposit(new ObjectId(user.id), body);
    return NextResponse.json({ deposit }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const result = await recordDepositRefund(
      new ObjectId(user.id),
      body.depositId,
      body
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || "";
    await deleteSecurityDeposit(new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
