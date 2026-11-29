"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Archive, Calendar, Check, MapPin, Plane, Plus, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";

interface PlanItem {
  id: string;
  name: string;
  description?: string;
  groupType: string;
  category?: string;
  location?: string;
  status: string;
  myRole: string;
  memberCount: number;
  totalExpensePaise: number;
  expenseCount: number;
  startDate?: string;
  endDate?: string;
}

interface FriendOption {
  userId: string;
  friendId: string;
  fullName: string;
}

interface InvitationItem {
  groupId: string;
  moduleType: "TEMPORARY" | "MONTHLY";
  name: string;
  location?: string;
  invitedByName: string;
}

export default function TemporaryPlansPage() {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [groupType, setGroupType] = useState("trip");
  const [customCategory, setCustomCategory] = useState("");
  const [location, setLocation] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [friendIdInput, setFriendIdInput] = useState("");
  const [inviteFriendIds, setInviteFriendIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadPlans = useCallback(async () => {
    try {
      const [gRes, invRes, fRes] = await Promise.all([
        fetch("/api/groups?moduleType=TEMPORARY"),
        fetch("/api/groups/invitations"),
        fetch("/api/friends"),
      ]);
      if (gRes.ok) {
        const d = await gRes.json();
        setPlans(d.groups || []);
      }
      if (invRes.ok) {
        const inv = await invRes.json();
        setInvitations(
          (inv.invitations || []).filter(
            (i: InvitationItem) => i.moduleType !== "MONTHLY"
          )
        );
      }
      if (fRes.ok) {
        const f = await fRes.json();
        setFriends(f.friends || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const handleInvitation = async (
    groupId: string,
    action: "accept" | "reject"
  ) => {
    const res = await fetch(`/api/groups/${groupId}/invitations`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      toast.success(
        action === "accept" ? "Joined plan!" : "Invitation declined"
      );
      loadPlans();
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => loadPlans());
  }, [loadPlans]);

  const addFriendIdChip = () => {
    const cleaned = friendIdInput.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      toast.error("Enter a valid 6-digit Friend ID");
      return;
    }
    if (!inviteFriendIds.includes(cleaned)) {
      setInviteFriendIds((prev) => [...prev, cleaned]);
    }
    setFriendIdInput("");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const finalInviteIds = [...inviteFriendIds];
      const pendingInput = friendIdInput.trim();
      if (/^\d{6}$/.test(pendingInput) && !finalInviteIds.includes(pendingInput)) {
        finalInviteIds.push(pendingInput);
      }

      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleType: "TEMPORARY",
          name,
          description,
          groupType,
          category: groupType === "custom" ? customCategory : groupType,
          location,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          currency: "INR",
          memberIds: selectedFriends,
          inviteFriendIds: finalInviteIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create plan");
        return;
      }
      toast.success(`Plan "${name}" created! Invitations sent.`);
      setName("");
      setDescription("");
      setLocation("");
      setFriendIdInput("");
      setSelectedFriends([]);
      setInviteFriendIds([]);
      setModalOpen(false);
      loadPlans();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Temporary Plans</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage trips, parties, outings, shopping, and events with defined start and end dates.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> Create Plan
        </Button>
      </div>

      {invitations.length > 0 && (
        <Card className="border-blue-200 dark:border-blue-800">
          <CardContent className="p-4 space-y-2.5">
            <h2 className="text-sm font-semibold">
              Pending Plan Invitations ({invitations.length})
            </h2>
            {invitations.map((inv) => (
              <div
                key={inv.groupId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--muted)] p-3 text-sm"
              >
                <div>
                  <p className="font-semibold">{inv.name}</p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Invited by {inv.invitedByName}
                    {inv.location ? ` • ${inv.location}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => handleInvitation(inv.groupId, "accept")}
                  >
                    <Check className="h-4 w-4" /> Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleInvitation(inv.groupId, "reject")}
                  >
                    <X className="h-4 w-4" /> Decline
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Plane className="mx-auto h-10 w-10 text-[#2563EB] mb-3" />
            <h3 className="font-semibold text-lg">No Temporary Plans Yet</h3>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 mb-4">
              Create a plan for Goa Trip, Weekend Outing, or Birthday Party and invite friends by their 6-digit Friend ID.
            </p>
            <Button onClick={() => setModalOpen(true)}>Create Your First Plan</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <Link key={p.id} href={`/plans/${p.id}`}>
              <Card className="h-full hover:border-[#2563EB] transition-colors">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-base">{p.name}</h3>
                      <p className="text-xs text-[var(--muted-foreground)] capitalize">
                        {p.category || p.groupType} • {p.memberCount} members
                      </p>
                    </div>
                    <Badge variant={p.status === "archived" ? "warning" : "default"}>
                      {p.status === "archived" ? (
                        <span className="inline-flex items-center gap-1">
                          <Archive className="h-3 w-3" /> Archived
                        </span>
                      ) : (
                        p.myRole
                      )}
                    </Badge>
                  </div>

                  {(p.location || p.startDate) && (
                    <div className="text-xs text-[var(--muted-foreground)] space-y-1">
                      {p.location && (
                        <p className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" /> {p.location}
                        </p>
                      )}
                      {p.startDate && (
                        <p className="flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />{" "}
                          {new Date(p.startDate).toLocaleDateString("en-IN")}
                          {p.endDate
                            ? ` → ${new Date(p.endDate).toLocaleDateString("en-IN")}`
                            : ""}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-sm">
                    <span className="text-[var(--muted-foreground)]">
                      {p.expenseCount} expenses
                    </span>
                    <span className="font-semibold">
                      {formatCurrency(p.totalExpensePaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Temporary Plan"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Plan Name *</label>
              <Input
                placeholder="e.g. Goa Trip, Birthday Party"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={groupType}
                onChange={(e) => setGroupType(e.target.value)}
              >
                <option value="trip">Trip / Vacation</option>
                <option value="party">Party / Celebration</option>
                <option value="food">Dinner / Outing</option>
                <option value="shopping">Shopping</option>
                <option value="general">Event / General</option>
                <option value="custom">Custom</option>
              </Select>
            </div>
          </div>

          {groupType === "custom" && (
            <div>
              <label className="block text-sm font-medium mb-1">Custom Category</label>
              <Input
                placeholder="e.g. Concert"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium mb-1">
                Location (Optional)
              </label>
              <Input
                placeholder="e.g. Goa"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Start Date</label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Date</label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Description</label>
            <Textarea
              placeholder="Plan details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-[60px]"
            />
          </div>

          {/* Invite by 6-digit Friend ID */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Invite by 6-Digit Friend ID
            </label>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. 482910"
                maxLength={6}
                value={friendIdInput}
                onChange={(e) => setFriendIdInput(e.target.value)}
              />
              <Button type="button" variant="outline" onClick={addFriendIdChip}>
                Add ID
              </Button>
            </div>
            {inviteFriendIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {inviteFriendIds.map((fid) => (
                  <Badge key={fid} className="font-mono">
                    ID: {fid}
                    <button
                      type="button"
                      className="ml-1.5"
                      onClick={() =>
                        setInviteFriendIds((prev) => prev.filter((x) => x !== fid))
                      }
                    >
                      ×
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {friends.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-1">
                Or Invite from Friends List
              </label>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--border)] p-2 space-y-1">
                {friends.map((f) => (
                  <label
                    key={f.userId}
                    className="flex items-center gap-2 text-sm px-2 py-1 rounded hover:bg-[var(--muted)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFriends.includes(f.userId)}
                      onChange={() =>
                        setSelectedFriends((prev) =>
                          prev.includes(f.userId)
                            ? prev.filter((x) => x !== f.userId)
                            : [...prev, f.userId]
                        )
                      }
                    />
                    <span>{f.fullName}</span>
                    <span className="text-xs font-mono text-[var(--muted-foreground)]">
                      ({f.friendId})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create Plan"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
