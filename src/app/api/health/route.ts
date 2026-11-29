import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb/client";

export async function GET() {
  const hasMongoUri = Boolean(process.env.MONGODB_URI);
  const dbName = process.env.MONGODB_DB_NAME || "splitmate";

  if (!hasMongoUri) {
    return NextResponse.json(
      {
        ok: false,
        hasMongoUri: false,
        dbName,
        error: "MONGODB_URI is not set in environment variables.",
      },
      { status: 500 }
    );
  }

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return NextResponse.json({ ok: true, hasMongoUri: true, dbName });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        hasMongoUri: true,
        dbName,
        error: err instanceof Error ? err.message : "Database ping failed",
      },
      { status: 503 }
    );
  }
}
