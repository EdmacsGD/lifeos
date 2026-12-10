import type { Metadata } from "next";
import { AssistantScreen } from "@/components/assistant/assistant-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Assistant" };

export default function AssistantPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <AssistantScreen />
    </ClientOnly>
  );
}
