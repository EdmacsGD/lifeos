"use client";

import { addDays, startOfMonth } from "date-fns";
import { ArrowRight, CalendarDays, ArrowUp, Flame, GraduationCap, ListTodo, NotebookPen, Play, Plus, Sparkles, Target, Timer, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useSettings } from "@/components/app/session";
import { AgendaRow } from "@/components/calendar/calendar-screen";
import { useCalendarItems, type CalItem } from "@/components/calendar/calendar-items";
import { EventDialog } from "@/components/calendar/event-dialog";
import { HabitLogButton } from "@/components/habits/habits-screen";
import { WeatherButton } from "@/components/dashboard/weather-button";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { QuickAddBar } from "@/components/tasks/tasks-screen";
import { Button } from "@/components/ui/button";
import { CheckButton } from "@/components/ui/check";
import { rowHover, stretchedButton } from "@/components/ui/row";
import { Skeleton } from "@/components/ui/misc";
import { Page } from "@/components/ui/page";
import { ProgressBar, ProgressRing } from "@/components/ui/progress";
import type { Task } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { daysBetween, describeDue, durationLabel, fromDateKey, greeting, longDate, shortDate, timeLabel, toDateKey } from "@/lib/dates";
import { goalProgress } from "@/lib/goals";
import { useNow } from "@/lib/hooks/use-now";
import { useToday } from "@/lib/hooks/use-today";
import { formatMoney } from "@/lib/money";
import { useCategories, useTransactions } from "@/lib/queries/expenses";
import { useFocusSessions } from "@/lib/queries/focus";
import { useGoals, useMilestones } from "@/lib/queries/goals";
import { countsByHabit, useHabitLogs, useHabits } from "@/lib/queries/habits";
import { useNotes } from "@/lib/queries/notes";
import { useStudyItems, useSubjects } from "@/lib/queries/study";
import { useActiveTasks, useToggleTask } from "@/lib/queries/tasks";
import { isScheduledOn } from "@/lib/streaks";
import { cn, groupBy, roundMoney, sum } from "@/lib/utils";
import { remainingMs, timerStatus, useTimer } from "@/stores/timer";
import { formatClock } from "@/components/focus/timer-engine";
import { useDisplayName } from "@/components/layout/user-menu";
import { useUi } from "@/stores/ui";
import { DayDial } from "./day-dial";

function Card({ title, icon: Icon, href, action, children, className }: { title: string; icon: typeof ListTodo; href?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("panel flex flex-col p-4 sm:p-5", className)}>
      <header className="mb-3 flex items-center gap-2">
        <Icon className="size-4 text-ink-3" />
        <h2 className="flex-1 text-[15px] font-semibold">
          {href ? (
            <Link href={href} className="group inline-flex items-center gap-1 hover:text-accent">
              {title}
              <ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
            </Link>
          ) : (
            title
          )}
        </h2>
        {action}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

export function DashboardScreen() {
  const today = useToday();
  const now = useNow(30_000);
  const name = useDisplayName();
  const dayStart = fromDateKey(today);
  const { items } = useCalendarItems(dayStart, addDays(dayStart, 1), { tasks: false, study: true });
  const focus = useFocusSessions(dayStart.toISOString(), addDays(dayStart, 1).toISOString());
  const tasks = useActiveTasks();
  const [openItem, setOpenItem] = useState<CalItem | null>(null);
  const router = useRouter();

  const dueToday = (tasks.data ?? []).filter((t) => !t.parent_id && !t.completed_at && t.due_date && t.due_date <= today);
  const allDay = items.filter((i) => i.allDay);
  const timed = items.filter((i) => !i.allDay);
  const summary = [
    dueToday.length ? `${dueToday.length} task${dueToday.length === 1 ? "" : "s"} due` : "no tasks due",
    timed.length ? `${timed.length} thing${timed.length === 1 ? "" : "s"} scheduled` : "a free calendar",
  ].join(" and ");

  return (
    <Page wide>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-ink-3">{longDate(now)}</p>
          <h1 className="font-display text-[30px] font-semibold leading-tight tracking-[-0.025em] sm:text-[36px]">
            {greeting(now)}, {name}
          </h1>
          <p className="mt-1 text-sm text-ink-2">Today you have {summary}.</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <WeatherButton />
          <AskBar />
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="panel p-4 sm:p-5 lg:col-span-5" aria-label="Today's schedule">
          <div className="mb-2 flex items-center gap-2">
            <CalendarDays className="size-4 text-ink-3" />
            <h2 className="flex-1 text-[15px] font-semibold">
              <Link href="/calendar" className="hover:text-accent">
                Your day
              </Link>
            </h2>
            <Button size="sm" variant="ghost" onClick={() => useUi.getState().openQuickAdd({ kind: "event", defaults: { date: today } })}>
              <Plus /> Event
            </Button>
          </div>
          <DayDial
            items={items}
            focus={(focus.data ?? []).map((f) => ({ start: new Date(f.started_at), end: new Date(f.ended_at) }))}
            now={now}
            dayStart={dayStart}
            onOpen={(i) => (i.event ? setOpenItem(i) : i.studyItem ? router.push(`/study?item=${i.studyItem.id}`) : router.push("/study?tab=plan"))}
          />
          {allDay.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {allDay.map((i) => (
                <button key={i.key} type="button" style={colorStyle(i.color)} onClick={() => (i.event ? setOpenItem(i) : router.push(`/study?item=${i.studyItem?.id}`))} className="rounded-full px-2.5 py-1 text-[12px] font-medium tint">
                  {i.title}
                </button>
              ))}
            </div>
          ) : null}
          {timed.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {timed.map((i) => (
                <li key={i.key}>
                  <AgendaRow item={i} onOpen={(x) => (x.event ? setOpenItem(x) : router.push(x.studyItem ? `/study?item=${x.studyItem.id}` : "/study?tab=plan"))} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-center text-[13px] text-ink-3">Nothing on the calendar today.</p>
          )}
        </section>

        <div className="grid gap-5 lg:col-span-7 lg:grid-cols-2">
          <TodayTasks tasks={dueToday} today={today} loading={tasks.isPending} className="lg:col-span-2" />
          <HabitsToday today={today} />
          <FocusToday today={today} />
        </div>

        <MoneyMonth today={today} className="lg:col-span-4" />
        <Deadlines today={today} className="lg:col-span-4" />
        <GoalsCard today={today} className="lg:col-span-4" />
        <RecentNotes today={today} className="lg:col-span-12" />
      </div>

      <EventDialog open={Boolean(openItem?.event)} event={openItem?.event ?? null} onOpenChange={(o) => !o && setOpenItem(null)} />
    </Page>
  );
}

function AskBar() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) router.push(`/assistant?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <form onSubmit={submit} className="flex w-full items-center gap-2 rounded-full border border-line bg-surface py-1 pl-4 pr-1 shadow-soft focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15 sm:w-[380px]">
      <Sparkles className="size-4 shrink-0 text-accent" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the assistant to plan or add something" aria-label="Ask the assistant" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
      <Button type="submit" size="icon-sm" className="rounded-full" aria-label="Ask" disabled={!q.trim()}>
        <ArrowUp />
      </Button>
    </form>
  );
}

function TodayTasks({ tasks, today, loading, className }: { tasks: Task[]; today: string; loading: boolean; className?: string }) {
  const toggle = useToggleTask();
  const [editing, setEditing] = useState<Task | null>(null);
  const sorted = [...tasks].sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "") || (a.due_time ?? "99").localeCompare(b.due_time ?? "99") || b.priority - a.priority);
  return (
    <Card title="Due today" icon={ListTodo} href="/tasks?view=today" className={className} action={tasks.length ? <span className="text-[13px] tabular text-ink-3">{tasks.length}</span> : undefined}>
      <QuickAddBar defaults={{ dueDate: today, listId: null }} today={today} placeholder="Add a task for today" />
      {loading ? (
        <div className="-mt-3 space-y-2">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : sorted.length === 0 ? (
        <p className="-mt-3 text-sm text-ink-2">Nothing due today. Add something above, or look at what is coming up.</p>
      ) : (
        <ul className="-mt-3 max-h-[280px] space-y-0.5 overflow-y-auto">
          {sorted.slice(0, 12).map((t) => {
            const due = describeDue(t.due_date, today, t.due_time);
            return (
              <li key={t.id} className={cn("relative flex items-center gap-2 rounded-[10px] px-1 py-1.5", rowHover)}>
                <CheckButton checked={false} priority={t.priority} onToggle={() => toggle(t)} label={`Complete ${t.title}`} className="z-10" />
                <button type="button" onClick={() => setEditing(t)} className={cn(stretchedButton, "min-w-0 flex-1 truncate text-sm after:rounded-[10px]")}>
                  {t.title}
                </button>
                {due.tone === "overdue" ? <span className="shrink-0 text-[12px] font-medium text-danger">{due.label}</span> : null}
              </li>
            );
          })}
        </ul>
      )}
      <TaskDialog open={Boolean(editing)} task={editing} onOpenChange={(o) => !o && setEditing(null)} />
    </Card>
  );
}

function HabitsToday({ today }: { today: string }) {
  const habits = useHabits();
  const logs = useHabitLogs(today);
  const counts = useMemo(() => countsByHabit(logs.data), [logs.data]);
  const list = (habits.data ?? []).filter((h) => !h.archived_at && isScheduledOn(h, fromDateKey(today)));
  const done = list.filter((h) => (counts.get(h.id)?.get(today) ?? 0) >= h.target_per_day).length;
  return (
    <Card title="Habits" icon={Flame} href="/habits" action={list.length ? <span className="text-[13px] tabular text-ink-3">{done}/{list.length}</span> : undefined}>
      {habits.isPending ? (
        <Skeleton className="h-16" />
      ) : list.length === 0 ? (
        <div className="text-sm text-ink-2">
          {(habits.data ?? []).length ? "No habits scheduled today." : "Build a routine, one small habit at a time."}
          {(habits.data ?? []).length === 0 ? (
            <Button asChild size="sm" variant="secondary" className="mt-3">
              <Link href="/habits">Add a habit</Link>
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-5 lg:grid-cols-4">
          {list.slice(0, 12).map((h) => {
            return (
              <li key={h.id} className="flex flex-col items-center gap-1 text-center">
                <HabitLogButton habit={h} count={counts.get(h.id)?.get(today) ?? 0} date={today} />
                <span className="max-w-full truncate text-[11px] text-ink-2" title={h.name}>
                  {h.name}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function FocusToday({ today }: { today: string }) {
  const { daily_focus_goal_minutes } = useSettings();
  const dayStart = fromDateKey(today);
  const sessions = useFocusSessions(dayStart.toISOString(), addDays(dayStart, 1).toISOString());
  const timer = useTimer();
  const status = timerStatus(timer);
  const seconds = sum((sessions.data ?? []).map((s) => s.duration_seconds));
  const pct = daily_focus_goal_minutes ? seconds / 60 / daily_focus_goal_minutes : 0;
  return (
    <Card title="Focus" icon={Timer} href="/focus">
      <div className="flex items-center gap-4">
        <ProgressRing value={pct} size={76} stroke={7} aria-label="Daily focus goal">
          <span className="text-[12px] font-semibold tabular">{Math.min(999, Math.round(pct * 100))}%</span>
        </ProgressRing>
        <div className="min-w-0">
          <p className="font-display text-[22px] font-semibold leading-none tabular">{durationLabel(seconds)}</p>
          <p className="mt-1 text-[12px] text-ink-3">
            {daily_focus_goal_minutes ? `of ${durationLabel(daily_focus_goal_minutes * 60)} goal` : "focused today"}, {(sessions.data ?? []).length} session{(sessions.data ?? []).length === 1 ? "" : "s"}
          </p>
        </div>
      </div>
      <div className="mt-auto pt-4">
        {status === "idle" ? (
          <Button asChild className="w-full" variant="secondary">
            <Link href="/focus?start=1">
              <Play /> Start a focus session
            </Link>
          </Button>
        ) : (
          <Button asChild className="w-full" variant="secondary">
            <Link href="/focus">
              <Timer /> {timer.mode === "focus" ? "Focus" : "Break"} {formatClock(remainingMs(timer))} {status === "paused" ? "(paused)" : "left"}
            </Link>
          </Button>
        )}
      </div>
    </Card>
  );
}

function MoneyMonth({ today, className }: { today: string; className?: string }) {
  const { currency, monthly_budget } = useSettings();
  const month = startOfMonth(fromDateKey(today));
  const txs = useTransactions(toDateKey(month), toDateKey(addDays(fromDateKey(today), 1)));
  const categories = useCategories();
  const expenses = (txs.data ?? []).filter((t) => t.kind === "expense");
  const spent = roundMoney(sum(expenses.map((t) => t.amount)));
  const byCat = [...groupBy(expenses, (t) => t.category_id ?? "none").entries()]
    .map(([id, list]) => ({ id, name: categories.data?.find((c) => c.id === id)?.name ?? "Uncategorized", total: roundMoney(sum(list.map((t) => t.amount))) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 3);
  const used = monthly_budget ? spent / monthly_budget : 0;
  return (
    <Card
      title="Spending this month"
      icon={Wallet}
      href="/expenses"
      className={className}
      action={
        <Button size="sm" variant="ghost" onClick={() => useUi.getState().openQuickAdd({ kind: "expense" })}>
          <Plus /> Log
        </Button>
      }
    >
      {txs.isPending ? (
        <Skeleton className="h-16" />
      ) : (
        <>
          <p className="font-display text-[28px] font-semibold leading-none tabular">{formatMoney(spent, currency)}</p>
          {monthly_budget ? (
            <>
              <ProgressBar value={used} tone={used > 1 ? "danger" : used > 0.85 ? "warning" : undefined} className="mt-3" aria-label="Budget used" />
              <p className="mt-1.5 text-[12px] text-ink-3">
                {used > 1 ? `${formatMoney(roundMoney(spent - monthly_budget), currency)} over the ${formatMoney(monthly_budget, currency)} budget` : `${formatMoney(roundMoney(monthly_budget - spent), currency)} left of ${formatMoney(monthly_budget, currency)}`}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-[12px] text-ink-3">No monthly budget set</p>
          )}
          {byCat.length ? (
            <ul className="mt-4 space-y-1.5 text-sm">
              {byCat.map((c) => (
                <li key={c.id} className="flex justify-between gap-2">
                  <span className="truncate text-ink-2">{c.name}</span>
                  <span className="shrink-0 font-medium tabular">{formatMoney(c.total, currency)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-ink-2">No spending logged yet this month.</p>
          )}
        </>
      )}
    </Card>
  );
}

function Deadlines({ today, className }: { today: string; className?: string }) {
  const items = useStudyItems();
  const subjects = useSubjects();
  const upcoming = (items.data ?? [])
    .filter((i) => i.status !== "done" && i.due_date && daysBetween(today, i.due_date) <= 14)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
    .slice(0, 5);
  return (
    <Card title="Study deadlines" icon={GraduationCap} href="/study?tab=deadlines" className={className}>
      {items.isPending ? (
        <Skeleton className="h-16" />
      ) : upcoming.length === 0 ? (
        <p className="text-sm text-ink-2">Nothing due in the next two weeks.</p>
      ) : (
        <ul className="space-y-2.5">
          {upcoming.map((i) => {
            const subject = subjects.data?.find((s) => s.id === i.subject_id);
            const due = describeDue(i.due_date, today);
            return (
              <li key={i.id}>
                <Link href={`/study?item=${i.id}`} style={colorStyle(subject?.color ?? "indigo")} className="flex items-center gap-3 hover:opacity-80">
                  <span className="h-8 w-1 shrink-0 rounded-full fill-c" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{i.title}</span>
                    <span className="text-[12px] text-ink-3">
                      {i.kind === "exam" ? "Exam" : i.kind[0].toUpperCase() + i.kind.slice(1)}
                      {subject ? `, ${subject.name}` : ""}
                    </span>
                  </span>
                  <span className={cn("shrink-0 text-[12px] font-medium", due.tone === "overdue" ? "text-danger" : due.tone === "today" ? "text-success" : "text-ink-2")}>{due.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function GoalsCard({ today, className }: { today: string; className?: string }) {
  const goals = useGoals();
  const milestones = useMilestones();
  const byGoal = useMemo(() => groupBy(milestones.data ?? [], (m) => m.goal_id), [milestones.data]);
  const active = (goals.data ?? []).filter((g) => g.status === "active").slice(0, 4);
  return (
    <Card title="Goals" icon={Target} href="/goals" className={className}>
      {goals.isPending ? (
        <Skeleton className="h-16" />
      ) : active.length === 0 ? (
        <div className="text-sm text-ink-2">
          No active goals.
          <Button asChild size="sm" variant="secondary" className="ml-2">
            <Link href="/goals">Set one</Link>
          </Button>
        </div>
      ) : (
        <ul className="space-y-3.5">
          {active.map((g) => {
            const p = goalProgress(g, byGoal.get(g.id) ?? []);
            return (
              <li key={g.id}>
                <Link href={`/goals/${g.id}`} className="block hover:opacity-80">
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{g.title}</span>
                    <span className="shrink-0 text-[12px] tabular text-ink-3">
                      {Math.round(p * 100)}%{g.target_date ? `, ${shortDate(fromDateKey(g.target_date), today)}` : ""}
                    </span>
                  </div>
                  <ProgressBar value={p} color={`var(--c-${g.color})`} aria-label={`${g.title} progress`} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function RecentNotes({ today, className }: { today: string; className?: string }) {
  const notes = useNotes();
  const recent = (notes.data ?? []).slice(0, 4);
  if (!notes.isPending && recent.length === 0) return null;
  return (
    <Card title="Recent notes" icon={NotebookPen} href="/notes" className={className}>
      {notes.isPending ? (
        <Skeleton className="h-16" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {recent.map((n) => (
            <li key={n.id}>
              <Link href={`/notes/${n.id}`} className="block h-full rounded-[14px] bg-surface-2/70 p-3 transition-colors hover:bg-surface-3/70">
                <span className="block truncate text-sm font-semibold">{n.title || "Untitled note"}</span>
                <span className="mt-1 line-clamp-2 text-[13px] text-ink-2">{n.preview || "No text yet"}</span>
                <span className="mt-2 block text-[11px] text-ink-3">
                  {toDateKey(new Date(n.updated_at)) === today ? `Edited ${timeLabel(new Date(n.updated_at))}` : `Edited ${shortDate(new Date(n.updated_at), today)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
