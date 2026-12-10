import type { Metadata } from "next";
import { CalendarScreen } from "@/components/calendar/calendar-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <CalendarScreen />
    </ClientOnly>
  );
}
