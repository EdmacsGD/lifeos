"use client";

import { AlignLeft, CalendarDays, ListTree, MoreHorizontal, Pencil, Sun, Sunrise, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import type { Task, TaskList } from "@/lib/database.types";
import { addDaysToKey, describeDue, type DateKey } from "@/lib/dates";
import { colorStyle } from "@/lib/colors";
import { useDeleteTask, useToggleTask, useUpdateTask } from "@/lib/queries/tasks";
import { cn } from "@/lib/utils";
import { CheckButton } from "@/components/ui/check";
import { rowHover, stretchedButton } from "@/components/ui/row";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";

const dueTone = {
  overdue: "text-danger",
  today: "text-success",
  soon: "text-accent",
  later: "text-ink-3",
  none: "text-ink-3",
} as const;

export function TaskItem({
  task,
  today,
  list,
  subtasks,
  onOpen,
  showList = true,
}: {
  task: Task;
  today: DateKey;
  list?: TaskList | null;
  subtasks?: { done: number; total: number };
  onOpen: (task: Task) => void;
  showList?: boolean;
}) {
  const toggle = useToggleTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const due = describeDue(task.due_date, today, task.due_time);
  const done = Boolean(task.completed_at);

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0, transition: { duration: 0.18 } }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="group relative"
    >
      <div className={cn("relative flex items-start gap-2 rounded-[12px] px-2 py-2", rowHover)}>
        <CheckButton
          checked={done}
          priority={task.priority}
          onToggle={() => toggle(task)}
          label={done ? `Mark ${task.title} as not done` : `Complete ${task.title}`}
          className="z-10 mt-[-2px]"
        />
        <div className="min-w-0 flex-1 pt-[3px]">
          <button type="button" onClick={() => onOpen(task)} className={cn(stretchedButton, "block w-full after:rounded-[12px]")}>
            <span className={cn("block text-[15px] leading-snug sm:text-sm", done && "text-ink-3 line-through decoration-ink-3/60")}>{task.title}</span>
          </button>
          {(task.notes || task.due_date || subtasks?.total || (showList && list)) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
              {task.due_date && !done ? (
                <span className={cn("inline-flex items-center gap-1 font-medium", dueTone[due.tone])}>
                  <CalendarDays className="size-3.5" />
                  {due.label}
                </span>
              ) : null}
              {subtasks && subtasks.total > 0 ? (
                <span className="inline-flex items-center gap-1 tabular">
                  <ListTree className="size-3.5" />
                  {subtasks.done}/{subtasks.total}
                </span>
              ) : null}
              {task.notes ? (
                <span className="inline-flex min-w-0 max-w-[16rem] items-center gap-1 truncate">
                  <AlignLeft className="size-3.5 shrink-0" />
                  <span className="truncate">{task.notes}</span>
                </span>
              ) : null}
              {showList && list ? (
                <span style={colorStyle(list.color)} className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full fill-c" />
                  {list.name}
                </span>
              ) : null}
            </div>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`More actions for ${task.title}`}
              className="relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-ink-3 opacity-100 transition-opacity hover:bg-surface-3 hover:text-ink data-[state=open]:opacity-100 sm:opacity-0 sm:focus:opacity-100 sm:group-hover:opacity-100"
            >
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onOpen(task)}>
              <Pencil /> Edit
            </DropdownMenuItem>
            {!done ? (
              <>
                <DropdownMenuItem onSelect={() => update.mutate({ id: task.id, patch: { due_date: today } })}>
                  <Sun /> Due today
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => update.mutate({ id: task.id, patch: { due_date: addDaysToKey(today, 1) } })}>
                  <Sunrise /> Due tomorrow
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => remove.mutate(task)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </motion.li>
  );
}
