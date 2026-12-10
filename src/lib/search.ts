import { CalendarDays, Flame, GraduationCap, ListTodo, NotebookPen, Receipt, Target, BookOpen, FolderOpen, type LucideIcon } from "lucide-react";
import type { SearchKind, SearchResult } from "@/lib/database.types";
import { toDateKey } from "@/lib/dates";

export const SEARCH_KIND_META: Record<SearchKind, { label: string; icon: LucideIcon }> = {
  task: { label: "Tasks", icon: ListTodo },
  note: { label: "Notes", icon: NotebookPen },
  event: { label: "Events", icon: CalendarDays },
  habit: { label: "Habits", icon: Flame },
  goal: { label: "Goals", icon: Target },
  transaction: { label: "Transactions", icon: Receipt },
  study_item: { label: "Deadlines", icon: GraduationCap },
  subject: { label: "Subjects", icon: BookOpen },
  task_list: { label: "Lists", icon: FolderOpen },
};

export const SEARCH_KIND_ORDER: SearchKind[] = ["task", "note", "event", "study_item", "goal", "habit", "transaction", "subject", "task_list"];

/** Where a search result opens. */
export function searchHref(r: SearchResult): string {
  switch (r.kind) {
    case "task":
      return `/tasks?task=${r.id}`;
    case "note":
      return `/notes/${r.id}`;
    case "event":
      return `/calendar?date=${r.ref_time ? toDateKey(new Date(r.ref_time)) : ""}&event=${r.id}`;
    case "habit":
      return `/habits?habit=${r.id}`;
    case "goal":
      return `/goals/${r.id}`;
    case "transaction":
      return `/expenses?month=${(r.ref_date ?? "").slice(0, 7)}&tx=${r.id}`;
    case "study_item":
      return `/study?item=${r.id}`;
    case "subject":
      return `/study?tab=subjects`;
    case "task_list":
      return `/tasks?list=${r.id}`;
  }
}
