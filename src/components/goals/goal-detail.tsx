"use client";

import confetti from "canvas-confetti";
import { Archive, ArchiveRestore, ArrowLeft, CalendarClock, Flag, Link2, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { LineChart } from "@/components/charts/charts";
import { HabitLogButton } from "@/components/habits/habits-screen";
import { QuickAddBar } from "@/components/tasks/tasks-screen";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { Button } from "@/components/ui/button";
import { CheckButton } from "@/components/ui/check";
import { rowHover, stretchedButton } from "@/components/ui/row";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { HabitIcon } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/misc";
import { Page, Section } from "@/components/ui/page";
import { ProgressRing } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import type { Goal, GoalMilestone, Task } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { describeDue, shortDate, type DateKey } from "@/lib/dates";
import { formatGoalValue, goalProgress, GOAL_CATEGORY_LABELS } from "@/lib/goals";
import { useToday } from "@/lib/hooks/use-today";
import {
  useAddGoalEntry, useDeleteGoal, useDeleteGoalEntry, useDeleteMilestone, useGoalEntries, useGoals, useMilestones, useSaveMilestone, useUpdateGoal,
} from "@/lib/queries/goals";
import { countsByHabit, useHabitLogs, useHabits, useUpdateHabit } from "@/lib/queries/habits";
import { useGoalTasks, useToggleTask } from "@/lib/queries/tasks";
import { habitStats } from "@/lib/streaks";
import { cn } from "@/lib/utils";
import { GoalDialog } from "./goal-dialog";
import { deadlineLabel } from "./goals-screen";

function celebrate() {
  void confetti({ particleCount: 120, spread: 75, origin: { y: 0.6 }, disableForReducedMotion: true });
}

export function GoalDetailFromRoute() {
  const { id } = useParams<{ id: string }>();
  return <GoalDetail id={id} />;
}

function GoalDetail({ id }: { id: string }) {
  const today = useToday();
  const goals = useGoals();
  const allMilestones = useMilestones();
  const goal = goals.data?.find((g) => g.id === id);
  const milestones = useMemo(() => (allMilestones.data ?? []).filter((m) => m.goal_id === id), [allMilestones.data, id]);

  if (goals.isPending) {
    return (
      <Page>
        <Skeleton className="mb-4 h-6 w-24" />
        <Skeleton className="mb-8 h-36 rounded-panel" />
        <Skeleton className="h-64 rounded-panel" />
      </Page>
    );
  }
  if (!goal) {
    return (
      <Page>
        <EmptyState
          icon={Flag}
          title="This goal does not exist"
          description="It may have been deleted."
          action={
            <Button asChild variant="secondary">
              <Link href="/goals">Back to goals</Link>
            </Button>
          }
        />
      </Page>
    );
  }
  return <LoadedGoal goal={goal} milestones={milestones} today={today} />;
}

function LoadedGoal({ goal, milestones, today }: { goal: Goal; milestones: GoalMilestone[]; today: DateKey }) {
  const router = useRouter();
  const confirm = useConfirm();
  const update = useUpdateGoal();
  const remove = useDeleteGoal();
  const [editing, setEditing] = useState(false);
  const progress = goalProgress(goal, milestones);
  const deadline = deadlineLabel(goal.target_date, today, goal.status);
  const reached = progress >= 1 && goal.status === "active" && (goal.progress_type === "numeric" || milestones.length > 0);

  const setStatus = (status: Goal["status"]) => {
    update.mutate({ id: goal.id, patch: { status, completed_at: status === "completed" ? new Date().toISOString() : null } });
    if (status === "completed") celebrate();
  };

  return (
    <Page>
      <Link href="/goals" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> Goals
      </Link>

      <header style={colorStyle(goal.color)} className="panel relative mb-6 overflow-hidden p-5 sm:p-6">
        <span className="absolute inset-y-0 left-0 w-1 fill-c" aria-hidden />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <ProgressRing value={progress} size={108} stroke={9} color="var(--c)" aria-label="Goal progress">
            <span className="text-center">
              <span className="block font-display text-[26px] font-semibold leading-none tabular">{Math.round(progress * 100)}%</span>
              <span className="text-[11px] text-ink-3">done</span>
            </span>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-c">{GOAL_CATEGORY_LABELS[goal.category]}</p>
            <h1 className="mt-0.5 font-display text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]">{goal.title}</h1>
            {goal.description ? <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{goal.description}</p> : null}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
              {goal.status === "completed" ? (
                <span className="inline-flex items-center gap-1 font-medium text-success">
                  <Trophy className="size-4" /> Reached {goal.completed_at ? shortDate(new Date(goal.completed_at), today) : ""}
                </span>
              ) : goal.status === "archived" ? (
                <span className="font-medium text-ink-3">Archived</span>
              ) : null}
              {deadline ? (
                <span className={cn("inline-flex items-center gap-1 font-medium", deadline.tone === "danger" ? "text-danger" : deadline.tone === "warning" ? "text-warning" : "text-ink-2")}>
                  <CalendarClock className="size-4" /> {deadline.text}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex gap-2 sm:self-start">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label="Goal actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {goal.status === "active" ? (
                  <DropdownMenuItem onSelect={() => setStatus("completed")}>
                    <Trophy /> Mark as reached
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => setStatus("active")}>
                    <RotateCcw /> Make active again
                  </DropdownMenuItem>
                )}
                {goal.status !== "archived" ? (
                  <DropdownMenuItem onSelect={() => setStatus("archived")}>
                    <Archive /> Archive
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => setStatus("active")}>
                    <ArchiveRestore /> Unarchive
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onSelect={async () => {
                    const ok = await confirm({
                      title: "Delete this goal?",
                      description: "Milestones and progress history are deleted. Linked tasks and habits are kept.",
                      confirmLabel: "Delete goal",
                      destructive: true,
                    });
                    if (ok) {
                      remove.mutate(goal.id);
                      router.push("/goals");
                    }
                  }}
                >
                  <Trash2 /> Delete goal
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {reached ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-success/10 px-4 py-3">
            <p className="text-sm font-medium">You hit the target. Mark this goal as reached?</p>
            <Button size="sm" onClick={() => setStatus("completed")}>
              <Trophy /> Mark as reached
            </Button>
          </div>
        ) : null}
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          {goal.progress_type === "numeric" ? <NumericProgress goal={goal} today={today} /> : <Milestones goal={goal} milestones={milestones} />}
        </div>
        <div className="space-y-5">
          <LinkedTasks goal={goal} today={today} />
          <LinkedHabits goal={goal} today={today} />
        </div>
      </div>

      <GoalDialog open={editing} onOpenChange={setEditing} goal={goal} />
    </Page>
  );
}

function Milestones({ goal, milestones }: { goal: Goal; milestones: GoalMilestone[] }) {
  const save = useSaveMilestone();
  const remove = useDeleteMilestone();
  const [draft, setDraft] = useState("");
  const done = milestones.filter((m) => m.completed_at).length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    save.mutate({ values: { goal_id: goal.id, title, position: milestones.length } });
    setDraft("");
  };

  const toggle = (m: GoalMilestone) => {
    const completed_at = m.completed_at ? null : new Date().toISOString();
    save.mutate({ id: m.id, values: { completed_at } });
    if (completed_at && done + 1 === milestones.length) celebrate();
  };

  return (
    <Section title="Milestones" action={milestones.length ? <span className="text-[13px] tabular text-ink-3">{done} of {milestones.length}</span> : undefined}>
      {milestones.length === 0 ? (
        <p className="mb-3 text-sm text-ink-2">Break the goal into steps you can tick off. Progress is the share of steps done.</p>
      ) : (
        <ul className="mb-2 space-y-0.5">
          {milestones.map((m) => (
            <li key={m.id} className="group flex items-center gap-1.5">
              <CheckButton checked={Boolean(m.completed_at)} onToggle={() => toggle(m)} color={`var(--c-${goal.color})`} label={`Complete ${m.title}`} />
              <input
                defaultValue={m.title}
                aria-label="Milestone"
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== m.title) save.mutate({ id: m.id, values: { title: v } });
                  else e.target.value = m.title;
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                className={cn("h-9 min-w-0 flex-1 rounded-[8px] bg-transparent px-1.5 text-sm outline-none focus:bg-surface-2", m.completed_at && "text-ink-3 line-through")}
              />
              <button
                type="button"
                aria-label={`Delete ${m.title}`}
                onClick={() => remove.mutate(m.id)}
                className="inline-flex size-8 items-center justify-center rounded-[8px] text-ink-3 opacity-100 hover:bg-surface-2 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a milestone" aria-label="New milestone" maxLength={200} />
        <Button type="submit" variant="secondary" size="icon" aria-label="Add milestone">
          <Plus />
        </Button>
      </form>
    </Section>
  );
}

function NumericProgress({ goal, today }: { goal: Goal; today: DateKey }) {
  const entries = useGoalEntries(goal.id);
  const add = useAddGoalEntry(goal.id);
  const remove = useDeleteGoalEntry(goal.id);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"add" | "set">("add");
  const [error, setError] = useState<string | null>(null);

  const points = useMemo(() => {
    let value = goal.start_value;
    const pts = [{ x: new Date(goal.created_at).getTime(), y: value, label: shortDate(new Date(goal.created_at), today) }];
    for (const e of entries.data ?? []) {
      value = Math.round((value + e.delta) * 100) / 100;
      pts.push({ x: new Date(e.created_at).getTime(), y: value, label: shortDate(new Date(e.created_at), today) });
    }
    return pts;
  }, [entries.data, goal.start_value, goal.created_at, today]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(amount.replace(",", "."));
    if (!amount.trim() || !Number.isFinite(n)) return setError("Enter a number.");
    const delta = Math.round((mode === "add" ? n : n - goal.current_value) * 100) / 100;
    if (delta === 0) return setError(mode === "add" ? "Enter an amount other than zero." : "That is already the current value.");
    setError(null);
    add.mutate({ delta, note: note.trim() });
    setAmount("");
    setNote("");
    if (goal.target_value !== null) {
      const next = goal.current_value + delta;
      const wasDone = goalProgress(goal) >= 1;
      if (!wasDone && goalProgress({ ...goal, current_value: next }) >= 1) celebrate();
    }
  };

  return (
    <Section title="Progress">
      <p className="mb-4">
        <span className="font-display text-[32px] font-semibold tabular">{formatGoalValue(goal.current_value, "")}</span>
        <span className="text-ink-2"> of {formatGoalValue(goal.target_value ?? 0, goal.unit)}</span>
      </p>
      <LineChart
        title={`${goal.title}: value over time`}
        points={points}
        formatValue={(v) => formatGoalValue(v, goal.unit)}
        target={goal.target_value !== null ? { value: goal.target_value, label: `Target ${formatGoalValue(goal.target_value, goal.unit)}` } : undefined}
      />
      <form onSubmit={submit} className="mt-5 space-y-2">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Add or set"
            value={mode}
            onChange={(e) => setMode(e.target.value as "add" | "set")}
            className="h-10 rounded-control border border-line bg-surface-2/60 px-2 text-sm"
          >
            <option value="add">Add</option>
            <option value="set">Set to</option>
          </select>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={mode === "add" ? "+2 or -1" : "New total"} aria-label="Amount" className="w-28" />
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" maxLength={300} className="min-w-40 flex-1" />
          <Button type="submit" loading={add.isPending}>
            Log
          </Button>
        </div>
        {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      </form>
      {(entries.data ?? []).length > 0 ? (
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {[...(entries.data ?? [])].reverse().map((e) => (
            <li key={e.id} className="group flex items-center gap-3 py-2.5 text-sm">
              <span className={cn("w-24 shrink-0 truncate font-semibold tabular", e.delta > 0 ? "text-success" : "text-danger")}>
                {e.delta > 0 ? "+" : ""}
                {formatGoalValue(e.delta, goal.unit)}
              </span>
              <span className={cn("min-w-0 flex-1 truncate", e.note ? "text-ink-2" : "text-ink-3")}>{e.note || "No note"}</span>
              <span className="shrink-0 text-[12px] text-ink-3">{shortDate(new Date(e.created_at), today)}</span>
              <button
                type="button"
                aria-label="Remove entry"
                onClick={() => remove.mutate(e)}
                className="inline-flex size-7 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

function LinkedTasks({ goal, today }: { goal: Goal; today: DateKey }) {
  const tasks = useGoalTasks(goal.id);
  const toggle = useToggleTask();
  const [editing, setEditing] = useState<Task | null>(null);
  const list = (tasks.data ?? []).filter((t) => !t.parent_id).sort((a, b) => Number(Boolean(a.completed_at)) - Number(Boolean(b.completed_at)));
  const open = list.filter((t) => !t.completed_at).length;
  return (
    <Section title="Tasks for this goal" action={list.length ? <span className="text-[13px] tabular text-ink-3">{open} open</span> : undefined}>
      <QuickAddBar defaults={{ dueDate: null, listId: null, goalId: goal.id }} today={today} placeholder="Add a task for this goal" />
      {list.length === 0 ? (
        <p className="-mt-3 text-sm text-ink-2">Tasks you add here are linked to the goal. You can also link existing tasks from the task editor.</p>
      ) : (
        <ul className="-mt-3 space-y-0.5">
          {list.map((t) => (
            <li key={t.id} className={cn("relative flex items-center gap-2 rounded-[10px] px-1 py-1.5", rowHover)}>
              <CheckButton
                checked={Boolean(t.completed_at)}
                priority={t.priority}
                onToggle={() => toggle(t)}
                label={t.completed_at ? `Mark ${t.title} as not done` : `Complete ${t.title}`}
                className="z-10"
              />
              <button type="button" onClick={() => setEditing(t)} className={cn(stretchedButton, "min-w-0 flex-1 truncate text-sm after:rounded-[10px]", t.completed_at && "text-ink-3 line-through")}>
                {t.title}
              </button>
              {t.due_date && !t.completed_at ? <span className="shrink-0 text-[12px] text-ink-3">{describeDue(t.due_date, today).label}</span> : null}
            </li>
          ))}
        </ul>
      )}
      <TaskDialog open={Boolean(editing)} task={editing} onOpenChange={(o) => !o && setEditing(null)} />
    </Section>
  );
}

function LinkedHabits({ goal, today }: { goal: Goal; today: DateKey }) {
  const habits = useHabits();
  const logs = useHabitLogs(today);
  const update = useUpdateHabit();
  const counts = useMemo(() => countsByHabit(logs.data), [logs.data]);
  const linked = (habits.data ?? []).filter((h) => h.goal_id === goal.id && !h.archived_at);
  const linkable = (habits.data ?? []).filter((h) => h.goal_id !== goal.id && !h.archived_at);

  return (
    <Section title="Habits that support it">
      {linked.length === 0 ? (
        <p className="mb-3 text-sm text-ink-2">Link a daily habit to keep the goal moving between milestones.</p>
      ) : (
        <ul className="mb-3 space-y-2">
          {linked.map((h) => {
            const c = counts.get(h.id) ?? new Map();
            const stats = habitStats(h, c, today);
            return (
              <li key={h.id} style={colorStyle(h.color)} className="flex items-center gap-3 rounded-[12px] bg-surface-2/60 px-3 py-2">
                <HabitIcon name={h.icon} className="size-4 text-c" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{h.name}</span>
                  <span className="text-[12px] text-ink-3">{stats.current} day streak</span>
                </span>
                <HabitLogButton habit={h} count={c.get(today) ?? 0} date={today} size={36} />
                <button
                  type="button"
                  aria-label={`Unlink ${h.name}`}
                  onClick={() => update.mutate({ id: h.id, patch: { goal_id: null } })}
                  className="inline-flex size-7 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-3"
                >
                  <X className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {linkable.length > 0 ? (
        <div className="flex items-center gap-2">
          <Link2 className="size-4 shrink-0 text-ink-3" />
          <Select
            aria-label="Link a habit"
            value=""
            placeholder="Link a habit"
            onValueChange={(id) => update.mutate({ id, patch: { goal_id: goal.id } })}
            options={linkable.map((h) => ({ value: h.id, label: h.name }))}
          />
        </div>
      ) : linked.length === 0 ? (
        <Button asChild variant="secondary" size="sm">
          <Link href="/habits">Create a habit</Link>
        </Button>
      ) : null}
    </Section>
  );
}
