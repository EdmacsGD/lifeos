"use client";

import { AnimatePresence } from "motion/react";
import {
  ArrowUpDown, CalendarRange, CheckCheck, FolderPlus, Inbox, Layers, ListTodo, MoreHorizontal, Pencil, Plus, Sun, Trash2,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/misc";
import { Page, PageHeader } from "@/components/ui/page";
import type { ColorName, Task, TaskList } from "@/lib/database.types";
import { addDaysToKey, daysBetween, describeDue, fromDateKey, longDate, shortDate, toDateKey, type DateKey } from "@/lib/dates";
import { colorStyle } from "@/lib/colors";
import { useToday } from "@/lib/hooks/use-today";
import { useActiveTasks, useCompletedTasks, useCreateList, useCreateTask, useDeleteList, useTaskLists, useUpdateList } from "@/lib/queries/tasks";
import { parseTaskInput } from "@/lib/task-parser";
import { cn, newId, plural } from "@/lib/utils";
import { TaskDialog } from "./task-dialog";
import { TaskItem } from "./task-item";

type View = "today" | "upcoming" | "inbox" | "all" | "completed";
type Sort = "smart" | "due" | "created" | "title";

const VIEWS: { id: View; label: string; icon: typeof Sun }[] = [
  { id: "today", label: "Today", icon: Sun },
  { id: "upcoming", label: "Upcoming", icon: CalendarRange },
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "all", label: "All tasks", icon: Layers },
  { id: "completed", label: "Completed", icon: CheckCheck },
];

type Group = { key: string; label: string; tone?: "danger"; tasks: Task[] };

function sortTasks(tasks: Task[], sort: Sort) {
  const byDue = (a: Task, b: Task) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
  return [...tasks].sort((a, b) => {
    if (sort === "title") return a.title.localeCompare(b.title);
    if (sort === "created") return b.created_at.localeCompare(a.created_at);
    if (sort === "due") return byDue(a, b) || b.priority - a.priority;
    return b.priority - a.priority || byDue(a, b) || a.created_at.localeCompare(b.created_at);
  });
}

/** Buckets by due date: Overdue, Today, Tomorrow, the next days by name, Later, No date. */
function groupByDue(tasks: Task[], today: DateKey, sort: Sort): Group[] {
  const groups = new Map<string, Group>();
  const add = (key: string, label: string, task: Task, tone?: "danger") => {
    if (!groups.has(key)) groups.set(key, { key, label, tone, tasks: [] });
    groups.get(key)!.tasks.push(task);
  };
  for (const t of tasks) {
    if (!t.due_date) add("~none", "No date", t);
    else {
      const diff = daysBetween(today, t.due_date);
      if (diff < 0) add("0-overdue", "Overdue", t, "danger");
      else if (diff === 0) add("1-today", "Today", t);
      else if (diff === 1) add("2-tomorrow", "Tomorrow", t);
      else if (diff < 7) add(`3-${t.due_date}`, longDate(fromDateKey(t.due_date)), t);
      else add("8-later", "Later", t);
    }
  }
  return [...groups.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((g) => ({ ...g, tasks: sortTasks(g.tasks, sort) }));
}

export function TasksScreen() {
  const today = useToday();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const listParam = params.get("list");
  const view: View = (params.get("view") as View) || (listParam ? "all" : "today");
  const openTaskId = params.get("task");

  const active = useActiveTasks();
  const completed = useCompletedTasks(view === "completed" || Boolean(listParam));
  const listsQuery = useTaskLists();
  const lists = useMemo(() => listsQuery.data ?? [], [listsQuery.data]);
  const currentList = listParam ? lists.find((l) => l.id === listParam) ?? null : null;

  const [sort, setSort] = useState<Sort>("smart");
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [listDialog, setListDialog] = useState<{ open: boolean; list: TaskList | null }>({ open: false, list: null });

  const setParams = (next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null) sp.delete(k);
      else sp.set(k, v);
    }
    router.replace(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
  };

  const allTasks = useMemo(() => [...(active.data ?? []), ...(completed.data ?? [])], [active.data, completed.data]);
  const taskFromUrl = openTaskId ? allTasks.find((t) => t.id === openTaskId) ?? null : null;
  const dialogTask = editing ?? taskFromUrl;

  const subtaskCounts = useMemo(() => {
    const m = new Map<string, { done: number; total: number }>();
    for (const t of active.data ?? []) {
      if (!t.parent_id) continue;
      const c = m.get(t.parent_id) ?? { done: 0, total: 0 };
      c.total++;
      if (t.completed_at) c.done++;
      m.set(t.parent_id, c);
    }
    return m;
  }, [active.data]);

  const listById = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const open = (active.data ?? []).filter((t) => !t.parent_id && !t.completed_at);

  const { groups, emptyCopy } = useMemo(() => {
    let source: Task[];
    let empty: { title: string; description: string };
    if (currentList) {
      source = open.filter((t) => t.list_id === currentList.id);
      empty = { title: `${currentList.name} is clear`, description: "Add a task below, or tag one with #" + currentList.name.replace(/\s+/g, "") + " from anywhere." };
    } else if (view === "today") {
      source = open.filter((t) => t.due_date && t.due_date <= today);
      empty = { title: "Nothing due today", description: "Enjoy the space, or plan something from Upcoming." };
    } else if (view === "upcoming") {
      source = open.filter((t) => t.due_date && t.due_date > today);
      empty = { title: "Nothing scheduled ahead", description: "Give tasks a date and they show up here, sorted by day." };
    } else if (view === "inbox") {
      source = open.filter((t) => !t.list_id);
      empty = { title: "Inbox zero", description: "New tasks without a list land here." };
    } else if (view === "all") {
      source = open;
      empty = { title: "No open tasks", description: "Add your first task. Dates, priorities and lists can be typed straight into the title." };
    } else {
      source = [];
      empty = { title: "No completed tasks yet", description: "Finished tasks are kept here so you can see what you got done." };
    }
    return { groups: groupByDue(source, today, sort), emptyCopy: empty };
  }, [open, view, currentList, today, sort]);

  const completedGroups = useMemo(() => {
    if (view !== "completed" && !currentList) return [];
    const done = (completed.data ?? []).filter((t) => !currentList || t.list_id === currentList.id);
    const map = new Map<string, Task[]>();
    for (const t of done) {
      const key = toDateKey(new Date(t.completed_at!));
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map.entries()].map(([key, tasks]) => ({
      key,
      label: key === today ? "Today" : key === addDaysToKey(today, -1) ? "Yesterday" : shortDate(fromDateKey(key), today),
      tasks,
    }));
  }, [completed.data, view, currentList, today]);

  const counts = {
    today: open.filter((t) => t.due_date && t.due_date <= today).length,
    upcoming: open.filter((t) => t.due_date && t.due_date > today).length,
    inbox: open.filter((t) => !t.list_id).length,
    all: open.length,
    completed: 0,
  };
  const overdue = open.filter((t) => t.due_date && t.due_date < today).length;

  const title = currentList?.name ?? VIEWS.find((v) => v.id === view)!.label;
  const description =
    view === "completed" && !currentList
      ? "Everything you finished recently"
      : `${plural(groups.reduce((n, g) => n + g.tasks.length, 0), "open task")}${overdue && view === "today" && !currentList ? `, ${overdue} overdue` : ""}`;

  const quickDefaults = {
    dueDate: view === "today" && !currentList ? today : null,
    listId: currentList?.id ?? null,
  };

  return (
    <Page wide>
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        {/* Views and lists */}
        <nav aria-label="Task views" className="-mx-4 mb-5 lg:mx-0 lg:mb-0">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 lg:sticky lg:top-8 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0">
            {VIEWS.map((v) => {
              const isOn = !currentList && view === v.id;
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setParams({ view: v.id, list: null, task: null })}
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-2.5 rounded-full border px-3.5 text-sm font-medium transition-colors lg:rounded-[10px] lg:border-0 lg:px-3",
                    isOn ? "border-accent/40 bg-accent/10 text-accent lg:bg-surface-2 lg:text-ink" : "border-line text-ink-2 hover:bg-surface-2",
                  )}
                >
                  <Icon className={cn("size-4", isOn ? "text-accent" : "text-ink-3")} />
                  <span className="lg:flex-1 lg:text-left">{v.label}</span>
                  {counts[v.id] > 0 ? <span className="text-[12px] tabular text-ink-3">{counts[v.id]}</span> : null}
                </button>
              );
            })}
            <div className="hidden px-3 pb-1 pt-5 text-[12px] font-medium text-ink-3 lg:flex lg:items-center lg:justify-between">
              Lists
              <button
                type="button"
                aria-label="New list"
                onClick={() => setListDialog({ open: true, list: null })}
                className="inline-flex size-6 items-center justify-center rounded-[6px] hover:bg-surface-2 hover:text-ink"
              >
                <Plus className="size-4" />
              </button>
            </div>
            <span className="mx-1 w-px shrink-0 bg-line lg:hidden" aria-hidden />
            {lists.map((l) => {
              const isOn = currentList?.id === l.id;
              const n = open.filter((t) => t.list_id === l.id).length;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setParams({ list: l.id, view: null, task: null })}
                  style={colorStyle(l.color)}
                  className={cn(
                    "flex h-9 shrink-0 items-center gap-2.5 rounded-full border px-3.5 text-sm font-medium transition-colors lg:rounded-[10px] lg:border-0 lg:px-3",
                    isOn ? "border-[var(--c)] tint lg:bg-surface-2 lg:text-ink" : "border-line text-ink-2 hover:bg-surface-2",
                  )}
                >
                  <span className="size-2.5 rounded-full fill-c" />
                  <span className="max-w-40 truncate lg:flex-1 lg:text-left">{l.name}</span>
                  {n > 0 ? <span className="text-[12px] tabular text-ink-3">{n}</span> : null}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setListDialog({ open: true, list: null })}
              className="flex h-9 shrink-0 items-center gap-2 rounded-full border border-dashed border-line-strong px-3.5 text-sm text-ink-3 hover:text-ink lg:hidden"
            >
              <FolderPlus className="size-4" /> New list
            </button>
          </div>
        </nav>

        <div className="min-w-0">
          <PageHeader
            title={title}
            description={description}
            actions={
              <>
                {currentList ? (
                  <ListMenu list={currentList} onEdit={() => setListDialog({ open: true, list: currentList })} onDeleted={() => setParams({ list: null, view: "all" })} />
                ) : null}
                {view !== "completed" || currentList ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm">
                        <ArrowUpDown /> Sort
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                      {(
                        [
                          ["smart", "Priority, then date"],
                          ["due", "Due date"],
                          ["created", "Newest first"],
                          ["title", "Title"],
                        ] as const
                      ).map(([id, label]) => (
                        <DropdownMenuCheckItem key={id} checked={sort === id} onCheckedChange={() => setSort(id)}>
                          {label}
                        </DropdownMenuCheckItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </>
            }
          />

          {view !== "completed" || currentList ? <QuickAddBar defaults={quickDefaults} today={today} /> : null}

          {active.isError ? (
            <ErrorState message="Your tasks could not be loaded." onRetry={() => active.refetch()} />
          ) : active.isPending ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-12 rounded-[12px]" />
              ))}
            </div>
          ) : view === "completed" && !currentList ? (
            completedGroups.length === 0 ? (
              <EmptyState icon={CheckCheck} title={emptyCopy.title} description={emptyCopy.description} />
            ) : (
              <TaskGroups groups={completedGroups} today={today} listById={listById} subtaskCounts={subtaskCounts} onOpen={setEditing} />
            )
          ) : groups.length === 0 ? (
            <EmptyState
              icon={view === "today" && !currentList ? Sun : ListTodo}
              title={emptyCopy.title}
              description={emptyCopy.description}
            />
          ) : (
            <TaskGroups groups={groups} today={today} listById={listById} subtaskCounts={subtaskCounts} onOpen={setEditing} showList={!currentList} />
          )}

          {currentList && completedGroups.length > 0 ? (
            <div className="mt-6">
              <button type="button" onClick={() => setShowDone((s) => !s)} className="text-sm font-medium text-ink-3 hover:text-ink">
                {showDone ? "Hide" : "Show"} {plural(completedGroups.reduce((n, g) => n + g.tasks.length, 0), "completed task")}
              </button>
              {showDone ? (
                <div className="mt-2 opacity-80">
                  <TaskGroups groups={completedGroups} today={today} listById={listById} subtaskCounts={subtaskCounts} onOpen={setEditing} showList={false} />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <TaskDialog
        open={Boolean(dialogTask)}
        task={dialogTask}
        onOpenChange={(o) => {
          if (!o) {
            setEditing(null);
            if (openTaskId) setParams({ task: null });
          }
        }}
      />
      <ListDialog state={listDialog} onClose={() => setListDialog({ open: false, list: null })} onCreated={(l) => setParams({ list: l.id, view: null })} />
    </Page>
  );
}

function TaskGroups({
  groups,
  today,
  listById,
  subtaskCounts,
  onOpen,
  showList = true,
}: {
  groups: { key: string; label: string; tone?: "danger"; tasks: Task[] }[];
  today: DateKey;
  listById: Map<string, TaskList>;
  subtaskCounts: Map<string, { done: number; total: number }>;
  onOpen: (t: Task) => void;
  showList?: boolean;
}) {
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <h2 className={cn("mb-1 flex items-baseline gap-2 px-2 text-[13px] font-semibold", g.tone === "danger" ? "text-danger" : "text-ink-2")}>
            {g.label}
            <span className="font-normal tabular text-ink-3">{g.tasks.length}</span>
          </h2>
          <ul className="divide-y divide-line/70">
            <AnimatePresence initial={false}>
              {g.tasks.map((t) => (
                <TaskItem
                  key={t.id}
                  task={t}
                  today={today}
                  list={t.list_id ? listById.get(t.list_id) : null}
                  subtasks={subtaskCounts.get(t.id)}
                  onOpen={onOpen}
                  showList={showList}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      ))}
    </div>
  );
}

/** One-line task entry with live recognition of dates, priorities and #lists. */
export function QuickAddBar({ defaults, today, placeholder }: { defaults: { dueDate: DateKey | null; listId: string | null; goalId?: string | null }; today: DateKey; placeholder?: string }) {
  const [text, setText] = useState("");
  const lists = useTaskLists().data ?? [];
  const createTask = useCreateTask();
  const createList = useCreateList();
  const monthFirst = typeof navigator !== "undefined" && navigator.language === "en-US";
  const parsed = parseTaskInput(text, today, { monthFirst });
  const matched = parsed.listToken ? lists.find((l) => l.name.toLowerCase() === parsed.listToken!.toLowerCase()) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsed.title.trim()) return;
    let listId = defaults.listId;
    if (parsed.listToken) {
      try {
        listId = matched ? matched.id : (await createList.mutateAsync({ name: parsed.listToken, color: "slate" })).id;
      } catch {
        return;
      }
    }
    createTask.mutate({
      id: newId(),
      title: parsed.title.trim().slice(0, 500),
      due_date: parsed.dueDate ?? defaults.dueDate,
      priority: parsed.priority ?? 0,
      list_id: listId,
      goal_id: defaults.goalId ?? null,
    });
    setText("");
  };

  return (
    <form onSubmit={submit} className="mb-6">
      <div className="flex items-center gap-2 rounded-[14px] border border-line bg-surface px-3 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
        <Plus className="size-5 shrink-0 text-accent" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder ?? "Add a task. Try: Call coach tomorrow !high"}
          aria-label="Add a task"
          maxLength={600}
          className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
        />
        {text.trim() ? (
          <Button type="submit" size="sm">
            Add
          </Button>
        ) : null}
      </div>
      {parsed.matches.length > 0 ? (
        <p className="mt-2 flex flex-wrap gap-1.5 px-1 text-[12px] text-ink-3" aria-live="polite">
          {parsed.dueDate ? <span className="rounded-full bg-surface-2 px-2 py-0.5">Due {describeDue(parsed.dueDate, today).label}</span> : null}
          {parsed.priority ? <span className="rounded-full bg-surface-2 px-2 py-0.5">{["", "Low", "Medium", "High"][parsed.priority]} priority</span> : null}
          {parsed.listToken ? <span className="rounded-full bg-surface-2 px-2 py-0.5">{matched ? `List: ${matched.name}` : `New list: ${parsed.listToken}`}</span> : null}
        </p>
      ) : null}
    </form>
  );
}

function ListMenu({ list, onEdit, onDeleted }: { list: TaskList; onEdit: () => void; onDeleted: () => void }) {
  const confirm = useConfirm();
  const remove = useDeleteList();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label="List actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> Rename or recolor
        </DropdownMenuItem>
        <DropdownMenuItem
          destructive
          onSelect={async () => {
            const ok = await confirm({
              title: `Delete "${list.name}"?`,
              description: "The tasks in it are kept and move to the Inbox.",
              confirmLabel: "Delete list",
              destructive: true,
            });
            if (ok) remove.mutate(list.id, { onSuccess: onDeleted });
          }}
        >
          <Trash2 /> Delete list
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ListDialog({
  state,
  onClose,
  onCreated,
}: {
  state: { open: boolean; list: TaskList | null };
  onClose: () => void;
  onCreated: (list: TaskList) => void;
}) {
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      {state.open ? <ListForm key={state.list?.id ?? "new"} list={state.list} onClose={onClose} onCreated={onCreated} /> : null}
    </Dialog>
  );
}

function ListForm({ list, onClose, onCreated }: { list: TaskList | null; onClose: () => void; onCreated: (list: TaskList) => void }) {
  const [name, setName] = useState(list?.name ?? "");
  const [color, setColor] = useState<ColorName>(list?.color ?? "blue");
  const [error, setError] = useState<string | null>(null);
  const create = useCreateList();
  const update = useUpdateList();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError("Name the list.");
    if (list) {
      update.mutate({ id: list.id, patch: { name: n, color } });
      onClose();
    } else {
      create.mutate(
        { name: n, color },
        {
          onSuccess: (l) => {
            onCreated(l);
            onClose();
          },
        },
      );
    }
  };

  return (
    <DialogContent
      title={list ? "Edit list" : "New list"}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="list-form" loading={create.isPending}>
            {list ? "Save changes" : "Create list"}
          </Button>
        </>
      }
    >
      <form id="list-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name" htmlFor="list-name" error={error}>
          <Input id="list-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={60} placeholder="School, Home, Side project..." />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
      </form>
    </DialogContent>
  );
}
