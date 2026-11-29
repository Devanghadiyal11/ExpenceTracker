import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireAuth } from "@/lib/auth/session";
import { recordBillPayment } from "@/services/expense.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();

    const result = await recordBillPayment(new ObjectId(user.id), id, {
      amountRupees: body.amountRupees,
      paymentMethod: body.paymentMethod || "upi",
      paidAt: body.paidAt,
      referenceNumber: body.referenceNumber,
      attachmentUrl: body.attachmentUrl,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
