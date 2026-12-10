import type { Metadata } from "next";
import { TasksScreen } from "@/components/tasks/tasks-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <TasksScreen />
    </ClientOnly>
  );
}
