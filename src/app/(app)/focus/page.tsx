import type { Metadata } from "next";
import { FocusScreen } from "@/components/focus/focus-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Focus" };

export default function FocusPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <FocusScreen />
    </ClientOnly>
  );
}
