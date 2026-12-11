import type { Metadata } from "next";
import { SharedScreen } from "@/components/shared/shared-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Child costs" };

export default function SharedPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SharedScreen />
    </ClientOnly>
  );
}
