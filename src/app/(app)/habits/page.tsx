import type { Metadata } from "next";
import { HabitsScreen } from "@/components/habits/habits-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Habits" };

export default function HabitsPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <HabitsScreen />
    </ClientOnly>
  );
}
