"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, PasswordInput } from "@/components/ui/input";

export default function SettingsPage() {
  const router = useRouter();
  const [friendId, setFriendId] = useState("");
  const [fullName, setFullName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [email, setEmail] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setFriendId(d.user.friendId || "");
          setFullName(d.user.fullName);
          setMobileNumber(d.user.normalizedMobile);
          setEmail(d.user.email || "");
        }
      });
  }, []);

  const copyFriendId = () => {
    if (!friendId) return;
    navigator.clipboard.writeText(friendId);
    toast.success(`Copied Friend ID: ${friendId}`);
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to update profile");
      return;
    }
    toast.success("Profile updated!");
    router.refresh();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword,
        newPassword,
        confirmNewPassword,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Failed to change password");
      return;
    }
    toast.success("Password changed successfully!");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
  };

  const handleDeactivate = async () => {
    if (
      !confirm(
        "Are you sure you want to deactivate your account? You will be signed out immediately."
      )
    ) {
      return;
    }
    const res = await fetch("/api/auth/me", { method: "DELETE" });
    if (res.ok) {
      toast.success("Account deactivated");
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Manage your SplitMate profile, password, and account status.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your 6-Digit Friend ID</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-mono font-bold tracking-widest text-[#2563EB]">
              {friendId || "------"}
            </p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">
              Share this permanent ID with friends or roommates so they can add you
              to Temporary Plans or Monthly Households.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={copyFriendId}>
            <Copy className="h-4 w-4" /> Copy ID
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profile Information</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Full Name</label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Mobile Number (Primary Identifier)
              </label>
              <Input value={mobileNumber} disabled />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Email Address (Optional)
              </label>
              <Input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit">Save Profile</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
          <p className="text-xs text-[var(--muted-foreground)]">
            For your security, SplitMate stores passwords using one-way encryption
            (bcrypt) and cannot display your existing saved password. Use the eye
            icon on each field below to show or hide what you type.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Current Password
              </label>
              <PasswordInput
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">New Password</label>
              <PasswordInput
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Confirm New Password
              </label>
              <PasswordInput
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit">Update Password</Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-red-200 dark:border-red-900">
        <CardHeader>
          <CardTitle className="text-[#DC2626]">Account Deactivation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-[var(--muted-foreground)]">
            Deactivating your account signs you out and prevents login while
            preserving shared financial history for your groups.
          </p>
          <Button variant="destructive" onClick={handleDeactivate}>
            Deactivate Account
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
