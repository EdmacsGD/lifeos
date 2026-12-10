import type { Metadata } from "next";
import { StudyScreen } from "@/components/study/study-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Study" };

export default function StudyPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <StudyScreen />
    </ClientOnly>
  );
}
