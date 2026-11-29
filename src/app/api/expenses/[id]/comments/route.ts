import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  addExpenseComment,
  deleteExpenseComment,
  listExpenseComments,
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
    const comments = await listExpenseComments(db, id, user.id);
    return NextResponse.json({ comments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const db = await getDb();
    const comment = await addExpenseComment(
      db,
      new ObjectId(user.id),
      id,
      body.message || ""
    );
    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const commentId = searchParams.get("commentId") || "";
    const db = await getDb();
    await deleteExpenseComment(db, new ObjectId(user.id), commentId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
