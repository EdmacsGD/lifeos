import type { Metadata } from "next";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <SettingsScreen />
    </ClientOnly>
  );
}
