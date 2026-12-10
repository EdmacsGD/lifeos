"use client";

import { EventDialog } from "@/components/calendar/event-dialog";
import { TransactionDialog } from "@/components/expenses/transaction-dialog";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { useUi } from "@/stores/ui";

/** Create dialogs that any screen (and the command palette) can open. */
export function QuickAddHost() {
  const quickAdd = useUi((s) => s.quickAdd);
  const close = useUi((s) => s.closeQuickAdd);
  const onOpenChange = (open: boolean) => {
    if (!open) close();
  };
  return (
    <>
      <TaskDialog
        open={quickAdd?.kind === "task"}
        onOpenChange={onOpenChange}
        defaults={quickAdd?.kind === "task" ? quickAdd.defaults : undefined}
      />
      <EventDialog
        open={quickAdd?.kind === "event"}
        onOpenChange={onOpenChange}
        defaults={quickAdd?.kind === "event" ? quickAdd.defaults : undefined}
      />
      <TransactionDialog
        open={quickAdd?.kind === "expense"}
        onOpenChange={onOpenChange}
        defaultKind={quickAdd?.kind === "expense" ? quickAdd.defaults?.kind : undefined}
      />
    </>
  );
}
