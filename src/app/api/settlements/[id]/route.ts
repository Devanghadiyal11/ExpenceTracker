import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireAuth } from "@/lib/auth/session";
import { deleteSettlement, updateSettlementStatus } from "@/services/settlement.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const status = body.status === "completed" ? "completed" : "cancelled";

    const result = await updateSettlementStatus(new ObjectId(user.id), id, status);
    return NextResponse.json({ settlement: result });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    await deleteSettlement(new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
