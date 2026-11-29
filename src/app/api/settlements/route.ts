import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { settlementSchema } from "@/lib/validations/schemas";
import { listSettlements, recordSettlement } from "@/services/settlement.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const groupId = searchParams.get("groupId") || undefined;
    const db = await getDb();

    const settlements = await listSettlements(db, new ObjectId(user.id), groupId);
    return NextResponse.json({ settlements });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = settlementSchema.parse(body);

    const settlement = await recordSettlement(new ObjectId(user.id), parsed);
    return NextResponse.json({ settlement }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
