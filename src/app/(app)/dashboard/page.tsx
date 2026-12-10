import type { Metadata } from "next";
import { DashboardScreen } from "@/components/dashboard/dashboard-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <DashboardScreen />
    </ClientOnly>
  );
}
