import type { Metadata } from "next";
import { GoalsScreen } from "@/components/goals/goals-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Goals" };

export default function GoalsPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <GoalsScreen />
    </ClientOnly>
  );
}
