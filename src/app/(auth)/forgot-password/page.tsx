"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function ForgotPasswordPage() {
  const [mobileNumber, setMobileNumber] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleCheckRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobileNumber }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(data.error);
        toast.info("SMS OTP provider is not configured yet.");
      } else {
        setStatusMessage(data.message);
        toast.success(data.message);
      }
    } catch {
      toast.error("Request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-[var(--background)]">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center pb-2">
          <CardTitle className="text-2xl">Password Recovery</CardTitle>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            Mobile OTP recovery status
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 flex gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              OTP-based password reset requires an external SMS provider (e.g., Twilio)
              configured via <code className="font-mono">SMS_PROVIDER</code> in your
              environment variables. If you are logged in, you can change your password
              anytime in Settings.
            </div>
          </div>

          <form onSubmit={handleCheckRecovery} className="space-y-3">
            <div>
              <label className="block text-sm font-medium mb-1">
                Registered Mobile Number
              </label>
              <Input
                type="tel"
                placeholder="e.g. 9876543210"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Checking..." : "Request Password Reset"}
            </Button>
          </form>

          {statusMessage && (
            <p className="text-xs text-[var(--muted-foreground)] bg-[var(--muted)] p-3 rounded-lg">
              {statusMessage}
            </p>
          )}

          <div className="pt-2 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-sm text-[#2563EB] hover:underline"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
