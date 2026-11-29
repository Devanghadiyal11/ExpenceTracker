import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import { createGroupSchema } from "@/lib/validations/schemas";
import { createGroup, listUserGroups } from "@/services/group.service";
import { handleApiError } from "@/lib/utilities/api-response";
import type { GroupModuleType } from "@/types";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const mt = searchParams.get("moduleType");
    const moduleType: GroupModuleType | undefined =
      mt === "TEMPORARY" || mt === "MONTHLY" ? mt : undefined;

    const db = await getDb();
    const groups = await listUserGroups(db, new ObjectId(user.id), moduleType);
    return NextResponse.json({ groups });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = createGroupSchema.parse(body);

    const group = await createGroup(new ObjectId(user.id), parsed);
    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
