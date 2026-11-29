"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/utilities/money";

interface GroupItem {
  id: string;
  name: string;
  description?: string;
  groupType: string;
  currency: string;
  status: string;
  myRole: string;
  memberCount: number;
  totalExpensePaise: number;
  expenseCount: number;
}

interface FriendOption {
  userId: string;
  fullName: string;
  mobileNumber: string;
}

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [groupType, setGroupType] = useState("trip");
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadGroups = useCallback(async () => {
    try {
      const [gRes, fRes] = await Promise.all([
        fetch("/api/groups"),
        fetch("/api/friends"),
      ]);
      if (gRes.ok) {
        const d = await gRes.json();
        setGroups(d.groups || []);
      }
      if (fRes.ok) {
        const f = await fRes.json();
        setFriends(f.friends || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          groupType,
          currency: "INR",
          memberIds: selectedFriends,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create group");
        return;
      }
      toast.success(`Group "${name}" created!`);
      setName("");
      setDescription("");
      setSelectedFriends([]);
      setModalOpen(false);
      loadGroups();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Groups</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Create groups for trips, flatmate rent, household bills, and outings.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" /> Create Group
        </Button>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Users className="mx-auto h-10 w-10 text-[var(--muted-foreground)] mb-3" />
            <h3 className="font-semibold text-lg">No groups yet</h3>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 mb-4">
              Create a group like &quot;Manali Trip&quot; or &quot;Room Rent&quot; and invite your friends.
            </p>
            <Button onClick={() => setModalOpen(true)}>Create Your First Group</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <Link key={g.id} href={`/groups/${g.id}`}>
              <Card className="h-full hover:border-[#2563EB] transition-colors">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-base">{g.name}</h3>
                      <p className="text-xs text-[var(--muted-foreground)] capitalize">
                        {g.groupType} • {g.memberCount} members
                      </p>
                    </div>
                    <Badge variant={g.myRole === "admin" ? "default" : "secondary"}>
                      {g.myRole}
                    </Badge>
                  </div>
                  {g.description && (
                    <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">
                      {g.description}
                    </p>
                  )}
                  <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-sm">
                    <span className="text-[var(--muted-foreground)]">
                      {g.expenseCount} expenses
                    </span>
                    <span className="font-semibold">
                      {formatCurrency(g.totalExpensePaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create New Group">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Group Name *</label>
            <Input
              placeholder="e.g. Manali Trip, Flat Expenses"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Group Type</label>
            <Select value={groupType} onChange={(e) => setGroupType(e.target.value)}>
              <option value="trip">Trip</option>
              <option value="rent">Rent / Roommates</option>
              <option value="household">Household</option>
              <option value="food">Food</option>
              <option value="party">Party</option>
              <option value="shopping">Shopping</option>
              <option value="general">General</option>
              <option value="custom">Custom</option>
            </Select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Description <span className="text-[var(--muted-foreground)]">(Optional)</span>
            </label>
            <Textarea
              placeholder="What is this group for?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">
              Invite Friends ({selectedFriends.length} selected)
            </label>
            {friends.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                No friends added yet. You can add friends anytime from the Friends page
                or inside the group.
              </p>
            ) : (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border)] p-2 space-y-1">
                {friends.map((f) => (
                  <label
                    key={f.userId}
                    className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-[var(--muted)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFriends.includes(f.userId)}
                      onChange={() =>
                        setSelectedFriends((prev) =>
                          prev.includes(f.userId)
                            ? prev.filter((id) => id !== f.userId)
                            : [...prev, f.userId]
                        )
                      }
                    />
                    <span>{f.fullName}</span>
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {f.mobileNumber}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create Group"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
