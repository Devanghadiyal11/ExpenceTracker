import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { requireAuth } from "@/lib/auth/session";
import {
  getOrGenerateSmartInsights,
  updateInsightStatus,
} from "@/services/insights.service";
import { handleApiError } from "@/lib/utilities/api-response";
import type { InsightStatus } from "@/types";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const month =
      searchParams.get("month") || new Date().toISOString().slice(0, 7);
    const forceRefresh = searchParams.get("refresh") === "true";

    const db = await getDb();
    const data = await getOrGenerateSmartInsights(
      db,
      new ObjectId(user.id),
      month,
      forceRefresh
    );
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const allowed: InsightStatus[] = ["viewed", "applied", "dismissed"];
    const status: InsightStatus = allowed.includes(body.status)
      ? body.status
      : "viewed";

    const db = await getDb();
    await updateInsightStatus(db, new ObjectId(user.id), body.id, status);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
