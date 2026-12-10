import type { Metadata } from "next";
import { ExpensesScreen } from "@/components/expenses/expenses-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Expenses" };

export default function ExpensesPage() {
  return (
    <ClientOnly fallback={<PageSkeleton />}>
      <ExpensesScreen />
    </ClientOnly>
  );
}
