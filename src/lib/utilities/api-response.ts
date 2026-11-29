import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth/session";

export function handleApiError(error: unknown): NextResponse {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_")
  ) {
    throw error;
  }
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: error.issues[0]?.message || "Validation failed",
        details: error.issues,
      },
      { status: 400 }
    );
  }
  if (error instanceof Error) {
    // Business validation errors thrown by services
    const msg = error.message;
    const isClientError =
      msg.includes("must equal") ||
      msg.includes("must sum") ||
      msg.includes("Invalid") ||
      msg.includes("already") ||
      msg.includes("not found") ||
      msg.includes("Cannot") ||
      msg.includes("permission") ||
      msg.includes("Duplicate");
    if (isClientError) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    console.error("[API Error]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
  return NextResponse.json({ error: "Unknown error" }, { status: 500 });
}
