import type { Metadata } from "next";
import { GoalDetailFromRoute } from "@/components/goals/goal-detail";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Goal" };

export default function GoalPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <GoalDetailFromRoute />
    </ClientOnly>
  );
}
