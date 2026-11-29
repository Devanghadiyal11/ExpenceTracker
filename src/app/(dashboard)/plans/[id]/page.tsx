"use client";

import { useParams } from "next/navigation";
import { GroupWorkspace } from "@/components/groups/GroupWorkspace";

export default function PlanDetailPage() {
  const params = useParams<{ id: string }>();
  return <GroupWorkspace groupId={params.id} />;
}
