"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Plus, Search, UserMinus, UserPlus, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utilities/money";
import { AddExpenseModal } from "@/components/expenses/AddExpenseModal";
import {
  SettleUpModal,
  type SettlementPrefill,
} from "@/components/settlements/SettleUpModal";

interface Friend {
  friendshipId: string;
  userId: string;
  friendId: string;
  fullName: string;
  mobileNumber: string;
}

interface PendingReq {
  friendshipId: string;
  userId: string;
  friendId: string;
  fullName: string;
  mobileNumber: string;
}

interface FriendIdMatch {
  id: string;
  friendId: string;
  fullName: string;
}

export default function FriendsPage() {
  const [userId, setUserId] = useState("");
  const [myFriendId, setMyFriendId] = useState("");
  const [userName, setUserName] = useState("");
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incoming, setIncoming] = useState<PendingReq[]>([]);
  const [outgoing, setOutgoing] = useState<PendingReq[]>([]);
  const [directBalances, setDirectBalances] = useState<Record<string, number>>({});

  const [lookupFriendId, setLookupFriendId] = useState("");
  const [matchedUser, setMatchedUser] = useState<FriendIdMatch | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [mobileToAdd, setMobileToAdd] = useState("");

  const [expenseFriendId, setExpenseFriendId] = useState<string | null>(null);
  const [settlePrefill, setSettlePrefill] = useState<SettlementPrefill | null>(null);

  const loadFriends = useCallback(async () => {
    const [meRes, frRes, balRes] = await Promise.all([
      fetch("/api/auth/me"),
      fetch("/api/friends"),
      fetch("/api/balances"),
    ]);
    if (meRes.ok) {
      const me = await meRes.json();
      setUserId(me.user.id);
      setMyFriendId(me.user.friendId || "");
      setUserName(me.user.fullName);
    }
    if (frRes.ok) {
      const d = await frRes.json();
      setFriends(d.friends || []);
      setIncoming(d.incomingRequests || []);
      setOutgoing(d.outgoingRequests || []);
    }
    if (balRes.ok) {
      const b = await balRes.json();
      const map: Record<string, number> = {};
      for (const item of b.directFriendBalances || []) {
        map[item.friendId] = item.netBalancePaise;
      }
      setDirectBalances(map);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadFriends());
  }, [loadFriends]);

  const handleLookupFriendId = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError("");
    setMatchedUser(null);
    const cleaned = lookupFriendId.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setLookupError("Enter an exact 6-digit Friend ID.");
      return;
    }
    const res = await fetch(
      `/api/users/search?friendId=${encodeURIComponent(cleaned)}`
    );
    const d = await res.json();
    if (!res.ok) {
      setLookupError(d.error || "Lookup failed");
      return;
    }
    if (!d.user) {
      setLookupError("No user found with that 6-digit Friend ID.");
      return;
    }
    setMatchedUser(d.user);
  };

  const sendRequest = async (payload: {
    targetUserId?: string;
    friendId?: string;
    mobileNumber?: string;
  }) => {
    const res = await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "Could not send friend request");
      return;
    }
    toast.success("Friend request sent!");
    setMobileToAdd("");
    setLookupFriendId("");
    setMatchedUser(null);
    loadFriends();
  };

  const respondRequest = async (id: string, action: "accept" | "reject") => {
    const res = await fetch(`/api/friends/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      toast.success(action === "accept" ? "Friend added!" : "Request rejected");
      loadFriends();
    }
  };

  const cancelOrRemove = async (friendshipId: string, label: string) => {
    const res = await fetch(`/api/friends/${friendshipId}`, { method: "DELETE" });
    if (res.ok) {
      toast.success(label);
      loadFriends();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Friends</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Add friends using their 6-digit Friend ID or mobile number.
          </p>
        </div>
        {myFriendId && (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm">
            <span className="text-[var(--muted-foreground)]">Your Friend ID:</span>
            <span className="font-mono font-bold text-[#2563EB]">{myFriendId}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(myFriendId);
                toast.success("Copied Friend ID!");
              }}
              className="rounded p-1 hover:bg-[var(--muted)]"
              title="Copy Friend ID"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Add Friend by 6-digit Friend ID or Mobile */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Find Friend by 6-Digit Friend ID</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleLookupFriendId} className="flex gap-2">
              <Input
                placeholder="Enter 6-digit Friend ID (e.g. 482910)"
                value={lookupFriendId}
                onChange={(e) => setLookupFriendId(e.target.value)}
                maxLength={6}
                required
              />
              <Button type="submit" variant="outline">
                <Search className="h-4 w-4" /> Find
              </Button>
            </form>
            {lookupError && (
              <p className="text-xs text-[#DC2626]">{lookupError}</p>
            )}
            {matchedUser && (
              <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--muted)] p-3 text-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2563EB] text-white font-bold">
                    {matchedUser.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-semibold">{matchedUser.fullName}</p>
                    <p className="text-xs font-mono text-[var(--muted-foreground)]">
                      ID: {matchedUser.friendId}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => sendRequest({ targetUserId: matchedUser.id })}
                >
                  <UserPlus className="h-4 w-4" /> Send Request
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Add Friend by Mobile Number</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendRequest({ mobileNumber: mobileToAdd });
              }}
              className="flex gap-2"
            >
              <Input
                type="tel"
                placeholder="e.g. 9876543211"
                value={mobileToAdd}
                onChange={(e) => setMobileToAdd(e.target.value)}
                required
              />
              <Button type="submit">
                <UserPlus className="h-4 w-4" /> Send Request
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Incoming Friend Requests ({incoming.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border)]">
            {incoming.map((req) => (
              <div
                key={req.friendshipId}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium">{req.fullName}</p>
                  <p className="text-xs text-[var(--muted-foreground)] font-mono">
                    ID: {req.friendId} • {req.mobileNumber}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => respondRequest(req.friendshipId, "accept")}
                  >
                    <Check className="h-4 w-4" /> Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => respondRequest(req.friendshipId, "reject")}
                  >
                    <X className="h-4 w-4" /> Reject
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Friends List */}
      <Card>
        <CardHeader>
          <CardTitle>Your Friends ({friends.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {friends.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
              No friends yet. Find a friend by their 6-digit Friend ID above.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {friends.map((f) => {
                const net = directBalances[f.userId] ?? 0;
                return (
                  <div
                    key={f.friendshipId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold">{f.fullName}</p>
                      <p className="text-xs text-[var(--muted-foreground)] font-mono">
                        ID: {f.friendId} • {f.mobileNumber}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          net > 0 ? "success" : net < 0 ? "danger" : "secondary"
                        }
                      >
                        {net > 0
                          ? `Owes you ${formatCurrency(net)}`
                          : net < 0
                          ? `You owe ${formatCurrency(-net)}`
                          : "Direct settled"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setExpenseFriendId(f.userId)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Direct Expense
                      </Button>
                      {net !== 0 && (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() =>
                            setSettlePrefill({
                              fromUserId: net < 0 ? userId : f.userId,
                              fromUserName: net < 0 ? userName : f.fullName,
                              toUserId: net < 0 ? f.userId : userId,
                              toUserName: net < 0 ? f.fullName : userName,
                              amountPaise: Math.abs(net),
                            })
                          }
                        >
                          Settle Up
                        </Button>
                      )}
                      <button
                        onClick={() => {
                          if (confirm(`Remove ${f.fullName} from friends?`)) {
                            void cancelOrRemove(
                              f.friendshipId,
                              `${f.fullName} removed`
                            );
                          }
                        }}
                        className="rounded p-1.5 text-[var(--muted-foreground)] hover:bg-red-50 hover:text-[#DC2626]"
                        title="Remove friend"
                      >
                        <UserMinus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {outgoing.length > 0 && (
            <div className="mt-6 pt-4 border-t border-[var(--border)]">
              <p className="text-xs font-semibold text-[var(--muted-foreground)] mb-2">
                Sent Requests ({outgoing.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {outgoing.map((o) => (
                  <div
                    key={o.friendshipId}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--muted)] px-3 py-1 text-xs"
                  >
                    <span>
                      {o.fullName} ({o.friendId})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        cancelOrRemove(o.friendshipId, "Request cancelled")
                      }
                      className="text-[#DC2626] hover:underline font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {userId && expenseFriendId && (
        <AddExpenseModal
          open={Boolean(expenseFriendId)}
          onClose={() => setExpenseFriendId(null)}
          onSuccess={loadFriends}
          currentUserId={userId}
          friends={friends}
          defaultFriendId={expenseFriendId}
        />
      )}

      <SettleUpModal
        open={Boolean(settlePrefill)}
        onClose={() => setSettlePrefill(null)}
        onSuccess={loadFriends}
        prefill={settlePrefill}
      />
    </div>
  );
}
