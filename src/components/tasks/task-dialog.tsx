"use client";

import { CalendarDays, Flag, Hash, Plus, Timer, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CheckButton } from "@/components/ui/check";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { ColorDot } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/confirm";
import type { Priority, Task } from "@/lib/database.types";
import { describeDue, type DateKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useGoals } from "@/lib/queries/goals";
import {
  useActiveTasks,
  useCreateList,
  useCreateTask,
  useDeleteTask,
  useTaskLists,
  useToggleTask,
  useUpdateTask,
} from "@/lib/queries/tasks";
import { parseTaskInput } from "@/lib/task-parser";
import { cn, newId } from "@/lib/utils";
import { useTimer } from "@/stores/timer";

export const PRIORITY_LABELS: Record<Priority, string> = { 0: "None", 1: "Low", 2: "Medium", 3: "High" };
export const PRIORITY_COLORS: Record<Priority, string> = {
  0: "var(--ink-3)",
  1: "var(--c-blue)",
  2: "var(--c-amber)",
  3: "var(--c-red)",
};

type Defaults = { dueDate?: DateKey | null; listId?: string | null; goalId?: string | null };

const monthFirst = () => typeof navigator !== "undefined" && navigator.language === "en-US";

export function TaskDialog({
  open,
  onOpenChange,
  task,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task | null;
  defaults?: Defaults;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <TaskForm key={task?.id ?? "new"} task={task ?? null} defaults={defaults} onDone={() => onOpenChange(false)} />
      ) : null}
    </Dialog>
  );
}

/** "No time" plus every quarter hour, in 24-hour time. Keeps an odd saved time (09:10) selectable. */
function timeOptions(current: string) {
  const times: string[] = [];
  for (let m = 0; m < 24 * 60; m += 15) times.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  if (current && !times.includes(current)) times.push(current);
  times.sort();
  return [{ value: "__none", label: "No time" }, ...times.map((t) => ({ value: t, label: t }))];
}

function TaskForm({ task, defaults, onDone }: { task: Task | null; defaults?: Defaults; onDone: () => void }) {
  const today = useToday();
  const router = useRouter();
  const confirm = useConfirm();
  const lists = useTaskLists().data ?? [];
  const goals = (useGoals().data ?? []).filter((g) => g.status === "active" || g.id === task?.goal_id);
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const createList = useCreateList();
  const setLink = useTimer((s) => s.setLink);

  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [dueDate, setDueDate] = useState<DateKey | null>(task?.due_date ?? defaults?.dueDate ?? null);
  const [dueTime, setDueTime] = useState(task?.due_time?.slice(0, 5) ?? "");
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 0);
  const [listId, setListId] = useState<string | null>(task?.list_id ?? defaults?.listId ?? null);
  const [goalId, setGoalId] = useState<string | null>(task?.goal_id ?? defaults?.goalId ?? null);
  const [ignore, setIgnore] = useState<Set<"date" | "priority" | "list">>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isNew = task === null;
  // Natural-language parsing only while creating: editing a title should never move its date.
  const parsed = useMemo(
    () => (isNew ? parseTaskInput(title, today, { monthFirst: monthFirst(), ignore }) : null),
    [isNew, title, today, ignore],
  );
  const matchedList = parsed?.listToken
    ? lists.find((l) => l.name.toLowerCase() === parsed.listToken!.toLowerCase()) ?? null
    : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const finalTitle = (parsed ? parsed.title : title).trim();
    if (!finalTitle) return setError("Give the task a title.");
    if (finalTitle.length > 500) return setError("Keep the title under 500 characters.");
    setError(null);
    const finalDate = parsed?.dueDate ?? dueDate;
    // A time only means something on a day.
    const finalTime = finalDate && dueTime ? dueTime : null;

    if (!isNew) {
      updateTask.mutate({ id: task.id, patch: { title: finalTitle, notes, due_date: dueDate, due_time: finalTime, priority, list_id: listId, goal_id: goalId } });
      onDone();
      return;
    }

    setSaving(true);
    let finalList = listId;
    try {
      if (parsed?.listToken) {
        finalList = matchedList ? matchedList.id : (await createList.mutateAsync({ name: parsed.listToken, color: "slate" })).id;
      }
    } catch {
      setSaving(false);
      return;
    }
    createTask.mutate({
      id: newId(),
      title: finalTitle,
      notes,
      due_date: finalDate,
      due_time: finalTime,
      priority: parsed?.priority ?? priority,
      list_id: finalList,
      goal_id: goalId,
    });
    setSaving(false);
    onDone();
  };

  const remove = async () => {
    if (!task) return;
    const ok = await confirm({
      title: "Delete this task?",
      description: "Its subtasks are deleted too. You can undo right after.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    deleteTask.mutate(task);
    onDone();
  };

  const startFocus = () => {
    if (!task) return;
    setLink({ taskId: task.id, subjectId: null, label: task.title });
    onDone();
    router.push("/focus?start=1");
  };

  const listOptions = [
    { value: "__none", label: "Inbox" },
    ...lists.map((l) => ({ value: l.id, label: l.name, icon: <ColorDot color={l.color} /> })),
  ];

  return (
    <DialogContent
      title={isNew ? "New task" : "Edit task"}
      size="md"
      footer={
        <>
          {!isNew ? (
            <Button type="button" variant="danger-ghost" className="mr-auto" onClick={remove}>
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="task-form" loading={saving}>
            {isNew ? "Add task" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field error={error}>
          <Input
            aria-label="Task title"
            placeholder={isNew ? "What needs doing? Try: Essay draft fri !high #school" : "Task title"}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            className="h-12 text-[16px] font-medium"
            maxLength={600}
          />
          {parsed && parsed.matches.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" aria-live="polite">
              {parsed.matches.map((m) => {
                const Icon = m.kind === "date" ? CalendarDays : m.kind === "priority" ? Flag : Hash;
                const label =
                  m.kind === "date"
                    ? describeDue(parsed.dueDate, today).label
                    : m.kind === "priority"
                      ? `${PRIORITY_LABELS[parsed.priority ?? 0]} priority`
                      : matchedList
                        ? matchedList.name
                        : `New list: ${parsed.listToken}`;
                return (
                  <span key={m.kind} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-accent/12 pl-2.5 pr-1 text-[12.5px] font-medium text-accent">
                    <Icon className="size-3.5" />
                    {label}
                    <button
                      type="button"
                      aria-label={`Keep "${m.text}" as text`}
                      onClick={() => setIgnore((s) => new Set(s).add(m.kind))}
                      className="inline-flex size-5 items-center justify-center rounded-full hover:bg-accent/20"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : null}
        </Field>

        <Textarea
          aria-label="Notes"
          placeholder="Notes"
          autoGrow
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="min-h-16"
          maxLength={10000}
        />

        <div className="grid gap-4 sm:grid-cols-[1fr_116px_1fr]">
          <Field label="Due date">
            <DatePicker value={parsed?.dueDate ?? dueDate} onChange={setDueDate} />
          </Field>
          <Field label="Time" hint={parsed?.dueDate ?? dueDate ? undefined : "Pick a date first"}>
            <Select
              aria-label="Due time"
              value={(parsed?.dueDate ?? dueDate) && dueTime ? dueTime : "__none"}
              onValueChange={(v) => setDueTime(v === "__none" ? "" : v)}
              options={timeOptions(dueTime)}
              disabled={!(parsed?.dueDate ?? dueDate)}
            />
          </Field>
          <Field label="List">
            <Select
              aria-label="List"
              value={(parsed?.listToken && matchedList?.id) || listId || "__none"}
              onValueChange={(v) => setListId(v === "__none" ? null : v)}
              options={listOptions}
            />
          </Field>
        </div>

        <Field label="Priority">
          <Segmented
            aria-label="Priority"
            className="w-full"
            value={String(parsed?.priority ?? priority) as `${Priority}`}
            onChange={(v) => setPriority(Number(v) as Priority)}
            options={([0, 1, 2, 3] as Priority[]).map((p) => ({
              value: String(p) as `${Priority}`,
              label: PRIORITY_LABELS[p],
              icon: p === 0 ? undefined : <Flag style={{ color: PRIORITY_COLORS[p] }} />,
            }))}
          />
        </Field>

        {goals.length > 0 ? (
          <Field label="Goal" hint="Linked tasks appear on the goal's page.">
            <Select
              aria-label="Goal"
              value={goalId ?? "__none"}
              onValueChange={(v) => setGoalId(v === "__none" ? null : v)}
              options={[{ value: "__none", label: "No goal" }, ...goals.map((g) => ({ value: g.id, label: g.title, icon: <ColorDot color={g.color} /> }))]}
            />
          </Field>
        ) : null}

        {task ? (
          <>
            <Subtasks parent={task} />
            {!task.completed_at ? (
              <Button type="button" variant="secondary" onClick={startFocus}>
                <Timer /> Focus on this task
              </Button>
            ) : null}
          </>
        ) : null}
      </form>
    </DialogContent>
  );
}

function Subtasks({ parent }: { parent: Task }) {
  const all = useActiveTasks().data ?? [];
  const subtasks = all.filter((t) => t.parent_id === parent.id);
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const toggle = useToggleTask();
  const [draft, setDraft] = useState("");
  const done = subtasks.filter((s) => s.completed_at).length;

  const add = () => {
    const title = draft.trim();
    if (!title) return;
    createTask.mutate({ id: newId(), title, parent_id: parent.id, list_id: parent.list_id, goal_id: parent.goal_id });
    setDraft("");
  };

  return (
    <div className="rounded-[14px] border border-line p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[13px] font-medium text-ink-2">Subtasks</h3>
        {subtasks.length > 0 ? (
          <span className="text-[12px] tabular text-ink-3">
            {done} of {subtasks.length} done
          </span>
        ) : null}
      </div>
      <ul className="space-y-0.5">
        {subtasks.map((s) => (
          <li key={s.id} className="group flex items-center gap-1">
            <CheckButton size={16} checked={Boolean(s.completed_at)} onToggle={() => toggle(s)} label={`Complete ${s.title}`} />
            <input
              defaultValue={s.title}
              aria-label="Subtask title"
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== s.title) updateTask.mutate({ id: s.id, patch: { title: v } });
                else e.target.value = s.title;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className={cn(
                "h-8 min-w-0 flex-1 rounded-[8px] bg-transparent px-1.5 text-sm outline-none focus:bg-surface-2",
                s.completed_at && "text-ink-3 line-through",
              )}
            />
            <button
              type="button"
              aria-label={`Delete ${s.title}`}
              onClick={() => deleteTask.mutate(s)}
              className="inline-flex size-7 items-center justify-center rounded-[8px] text-ink-3 opacity-0 transition-opacity hover:bg-surface-2 hover:text-danger focus:opacity-100 group-hover:opacity-100"
            >
              <X className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex items-center gap-2 pl-1">
        <Plus className="size-4 text-ink-3" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Add a subtask and press Enter"
          aria-label="New subtask"
          className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
          maxLength={500}
        />
      </div>
    </div>
  );
}
