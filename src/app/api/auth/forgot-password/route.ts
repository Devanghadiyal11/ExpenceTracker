import { NextResponse } from "next/server";

export async function POST() {
  const provider = process.env.SMS_PROVIDER || "none";
  if (provider === "none") {
    return NextResponse.json(
      {
        configured: false,
        error:
          "SMS OTP recovery is not configured on this server. Configure SMS_PROVIDER (e.g., Twilio) in environment variables to enable mobile OTP password reset.",
      },
      { status: 501 }
    );
  }

  return NextResponse.json(
    {
      configured: true,
      message: "OTP dispatch would be triggered via configured SMS provider.",
    },
    { status: 200 }
  );
}
