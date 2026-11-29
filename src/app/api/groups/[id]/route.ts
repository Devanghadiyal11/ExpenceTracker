import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCollections, getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { requireGroupAdmin } from "@/lib/permissions/access";
import { updateGroupSchema } from "@/lib/validations/schemas";
import { deleteGroup, getGroupDetails } from "@/services/group.service";
import { getGroupBalancesAndInstructions } from "@/services/balance.service";
import { handleApiError } from "@/lib/utilities/api-response";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const db = await getDb();

    const [group, balanceSummary] = await Promise.all([
      getGroupDetails(db, id, user.id),
      getGroupBalancesAndInstructions(db, id, user.id),
    ]);

    return NextResponse.json({ group, ...balanceSummary });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateGroupSchema.parse(body);

    const db = await getDb();
    const { group } = await requireGroupAdmin(db, id, user.id);
    const { groups } = getCollections(db);

    await groups.updateOne(
      { _id: group._id },
      {
        $set: {
          ...(parsed.name !== undefined ? { name: parsed.name } : {}),
          ...(parsed.description !== undefined
            ? { description: parsed.description }
            : {}),
          ...(parsed.groupType !== undefined
            ? { groupType: parsed.groupType }
            : {}),
          ...(parsed.category !== undefined ? { category: parsed.category } : {}),
          ...(parsed.location !== undefined ? { location: parsed.location } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address } : {}),
          ...(parsed.monthlyStartDay !== undefined
            ? { monthlyStartDay: parsed.monthlyStartDay }
            : {}),
          ...(parsed.status !== undefined ? { status: parsed.status } : {}),
          updatedAt: new Date(),
        },
      }
    );

    return NextResponse.json({ ok: true });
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
    await deleteGroup(new ObjectId(user.id), id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
