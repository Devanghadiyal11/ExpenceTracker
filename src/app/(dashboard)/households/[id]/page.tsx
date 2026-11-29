"use client";

import { useParams } from "next/navigation";
import { HouseholdDashboard } from "@/components/households/HouseholdDashboard";

export default function HouseholdDetailPage() {
  const params = useParams<{ id: string }>();
  return <HouseholdDashboard groupId={params.id} />;
}
