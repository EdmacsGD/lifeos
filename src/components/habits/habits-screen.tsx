"use client";

import { addDays } from "date-fns";
import { Archive, ArchiveRestore, Check, Flame, Minus, MoreHorizontal, Pencil, Plus, Sparkles, Trash2, Trophy } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type CSSProperties } from "react";
import { useSettings } from "@/components/app/session";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { HabitIcon } from "@/components/ui/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/misc";
import { Page, PageHeader } from "@/components/ui/page";
import { ProgressRing } from "@/components/ui/progress";
import type { Habit } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { addDaysToKey, fromDateKey, longDate, shortDate, startOfWeek, toDateKey, weekdayLabels, type DateKey, LOCALE } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { countsByHabit, useDeleteHabit, useHabitLogs, useHabits, useSetHabitCount, useUpdateHabit } from "@/lib/queries/habits";
import { habitStats, isScheduledOn, type HabitStats } from "@/lib/streaks";
import { cn, plural } from "@/lib/utils";
import { HABIT_PRESETS, HabitDialog, scheduleLabel, type HabitPreset } from "./habit-dialog";

export function HabitsScreen() {
  const today = useToday();
  const { week_starts_on } = useSettings();
  const habits = useHabits();
  const logs = useHabitLogs(today);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [dialog, setDialog] = useState<{ open: boolean; habit: Habit | null; preset: HabitPreset | null }>({ open: false, habit: null, preset: null });
  const [detailId, setDetailId] = useState<string | null>(params.get("habit"));
  const [showArchived, setShowArchived] = useState(false);

  const counts = useMemo(() => countsByHabit(logs.data), [logs.data]);
  const all = useMemo(() => habits.data ?? [], [habits.data]);
  const activeHabits = all.filter((h) => !h.archived_at);
  const archived = all.filter((h) => h.archived_at);
  const stats = useMemo(() => {
    const m = new Map<string, HabitStats>();
    for (const h of all) m.set(h.id, habitStats(h, counts.get(h.id) ?? new Map(), today));
    return m;
  }, [all, counts, today]);

  const dueToday = activeHabits.filter((h) => isScheduledOn(h, fromDateKey(today)));
  const doneToday = dueToday.filter((h) => stats.get(h.id)?.doneToday).length;
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(today, i - 6));
  const detail = detailId ? all.find((h) => h.id === detailId) ?? null : null;

  const closeDetail = () => {
    setDetailId(null);
    if (params.get("habit")) router.replace(pathname, { scroll: false });
  };

  return (
    <Page>
      <PageHeader
        title="Habits"
        description={
          dueToday.length === 0
            ? "Small things, repeated."
            : doneToday === dueToday.length
              ? dueToday.length === 1
                ? "Today's habit is done."
                : `All ${dueToday.length} habits are done for today.`
              : `${doneToday} of ${dueToday.length} done today`
        }
        actions={
          <Button onClick={() => setDialog({ open: true, habit: null, preset: null })}>
            <Plus /> New habit
          </Button>
        }
      />

      {habits.isError || logs.isError ? (
        <ErrorState message="Your habits could not be loaded." onRetry={() => void Promise.all([habits.refetch(), logs.refetch()])} />
      ) : habits.isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-panel" />
          ))}
        </div>
      ) : activeHabits.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Flame}
            title="Start with one small habit"
            description="Pick something you can do even on a busy day. Streaks only count the days you schedule."
            action={
              <div className="flex max-w-lg flex-wrap justify-center gap-2">
                {HABIT_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => setDialog({ open: true, habit: null, preset: p })}
                    style={colorStyle(p.color)}
                    className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-3.5 text-sm font-medium transition-colors hover:border-[var(--c)] hover:bg-surface-2"
                  >
                    <HabitIcon name={p.icon} className="size-4 text-c" />
                    {p.name}
                  </button>
                ))}
              </div>
            }
          />
        </div>
      ) : (
        <>
          {dueToday.length > 0 ? <TodayBar done={doneToday} total={dueToday.length} /> : null}
          <div className="mb-2 hidden grid-cols-[minmax(0,1fr)_auto] items-end gap-4 px-4 sm:grid">
            <span />
            <div className="grid grid-cols-7 gap-1.5 pr-[88px]">
              {days.map((d) => (
                <span key={d} className={cn("w-8 text-center text-[11px] font-medium", d === today ? "text-accent" : "text-ink-3")}>
                  {fromDateKey(d).toLocaleDateString(LOCALE, { weekday: "narrow" })}
                  <span className="block tabular">{fromDateKey(d).getDate()}</span>
                </span>
              ))}
            </div>
          </div>
          <ul className="space-y-2.5">
            <AnimatePresence initial={false}>
              {activeHabits.map((h) => (
                <HabitRow
                  key={h.id}
                  habit={h}
                  counts={counts.get(h.id) ?? new Map()}
                  stats={stats.get(h.id)!}
                  today={today}
                  days={days}
                  weekStartsOn={week_starts_on}
                  onOpen={() => setDetailId(h.id)}
                  onEdit={() => setDialog({ open: true, habit: h, preset: null })}
                />
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}

      {archived.length > 0 ? (
        <div className="mt-8">
          <button type="button" onClick={() => setShowArchived((s) => !s)} className="text-sm font-medium text-ink-3 hover:text-ink">
            {showArchived ? "Hide" : "Show"} {plural(archived.length, "archived habit")}
          </button>
          {showArchived ? (
            <ul className="mt-3 space-y-2">
              {archived.map((h) => (
                <ArchivedRow key={h.id} habit={h} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <HabitDialog
        open={dialog.open}
        habit={dialog.habit}
        preset={dialog.preset}
        onOpenChange={(o) => !o && setDialog({ open: false, habit: null, preset: null })}
      />
      <HabitDetail
        habit={detail}
        counts={detail ? counts.get(detail.id) ?? new Map() : new Map()}
        stats={detail ? stats.get(detail.id) ?? null : null}
        today={today}
        weekStartsOn={week_starts_on}
        onClose={closeDetail}
        onEdit={() => {
          if (detail) setDialog({ open: true, habit: detail, preset: null });
          closeDetail();
        }}
      />
    </Page>
  );
}

function TodayBar({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : done / total;
  return (
    <div className="mb-5 flex items-center gap-4 rounded-panel border border-line bg-surface px-4 py-3">
      <ProgressRing value={pct} size={46} stroke={5} aria-label="Habits done today">
        <span className="text-[12px] font-semibold tabular">{Math.round(pct * 100)}%</span>
      </ProgressRing>
      <div>
        <p className="text-sm font-semibold">{done === total ? "Everything for today is done" : `${total - done} left for today`}</p>
        <p className="text-[13px] text-ink-3">Tap a habit&apos;s button to log it. Past days can be fixed in the week grid.</p>
      </div>
    </div>
  );
}

/** Logs one more (or toggles for single-count habits). */
export function HabitLogButton({ habit, count, date, size = 44 }: { habit: Habit; count: number; date: DateKey; size?: number }) {
  const setCount = useSetHabitCount();
  const target = habit.target_per_day;
  const done = count >= target;
  const onClick = () => {
    if (target === 1) setCount.mutate({ habitId: habit.id, date, count: done ? 0 : 1 });
    else setCount.mutate({ habitId: habit.id, date, count: done ? 0 : count + 1 });
  };
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={target === 1 ? (done ? `Undo ${habit.name}` : `Mark ${habit.name} done`) : done ? `Reset ${habit.name}` : `Add one to ${habit.name} (${count} of ${target})`}
      style={colorStyle(habit.color)}
      className="relative shrink-0 rounded-full transition-transform active:scale-90"
    >
      <ProgressRing value={count / target} size={size} stroke={4} color="var(--c)" track="color-mix(in oklab, var(--c) 18%, transparent)">
        <motion.span
          initial={false}
          animate={{ scale: done ? [1, 1.15, 1] : 1 }}
          transition={{ duration: 0.3 }}
          className={cn("flex items-center justify-center rounded-full transition-colors", done ? "fill-c text-white" : "text-c")}
          style={{ width: size - 12, height: size - 12 }}
        >
          {done ? <Check className="size-5" strokeWidth={3} /> : target > 1 && count > 0 ? <span className="text-[12px] font-bold tabular">{count}</span> : <HabitIcon name={habit.icon} className="size-[18px]" />}
        </motion.span>
      </ProgressRing>
    </button>
  );
}

function HabitRow({
  habit,
  counts,
  stats,
  today,
  days,
  weekStartsOn,
  onOpen,
  onEdit,
}: {
  habit: Habit;
  counts: Map<DateKey, number>;
  stats: HabitStats;
  today: DateKey;
  days: DateKey[];
  weekStartsOn: 0 | 1;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const setCount = useSetHabitCount();
  const update = useUpdateHabit();
  const remove = useDeleteHabit();
  const confirm = useConfirm();
  const todayCount = counts.get(today) ?? 0;
  const scheduledToday = isScheduledOn(habit, fromDateKey(today));

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      style={colorStyle(habit.color)}
      className="group panel flex items-center gap-3 px-3 py-3 sm:gap-4 sm:px-4"
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] tint">
          <HabitIcon name={habit.icon} className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold">{habit.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[12px] text-ink-3">
            <span className={cn("inline-flex items-center gap-1 font-medium", stats.current > 0 ? "text-[var(--c-orange)]" : "")}>
              <Flame className="size-3.5" />
              {stats.current} day{stats.current === 1 ? "" : "s"}
            </span>
            <span>{scheduleLabel(habit.schedule_days, weekStartsOn)}</span>
            {habit.target_per_day > 1 ? (
              <span className="tabular">
                {todayCount}/{habit.target_per_day} {habit.unit}
              </span>
            ) : null}
          </span>
        </span>
      </button>

      <div className="hidden grid-cols-7 gap-1.5 sm:grid" role="group" aria-label={`${habit.name}, last 7 days`}>
        {days.map((d) => {
          const c = counts.get(d) ?? 0;
          const scheduled = isScheduledOn(habit, fromDateKey(d));
          const full = c >= habit.target_per_day;
          return (
            <button
              key={d}
              type="button"
              title={`${longDate(fromDateKey(d))}: ${c}/${habit.target_per_day}`}
              aria-label={`${longDate(fromDateKey(d))}, ${full ? "done" : "not done"}`}
              aria-pressed={full}
              onClick={() => setCount.mutate({ habitId: habit.id, date: d, count: full ? 0 : habit.target_per_day })}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-full transition-colors",
                full ? "fill-c text-white" : c > 0 ? "tint" : scheduled ? "bg-surface-2 hover:bg-surface-3" : "border border-dashed border-line text-ink-3/50",
                d === today && !full && "ring-1 ring-[var(--c)]",
              )}
            >
              {full ? <Check className="size-4" strokeWidth={3} /> : c > 0 ? <span className="text-[10px] font-bold">{c}</span> : null}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1">
        {habit.target_per_day > 1 && todayCount > 0 ? (
          <button
            type="button"
            aria-label={`Remove one from ${habit.name}`}
            onClick={() => setCount.mutate({ habitId: habit.id, date: today, count: todayCount - 1 })}
            className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
          >
            <Minus className="size-4" />
          </button>
        ) : null}
        {scheduledToday || todayCount > 0 ? (
          <HabitLogButton habit={habit} count={todayCount} date={today} />
        ) : (
          <span className="w-11 text-center text-[11px] text-ink-3">Day off</span>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`More actions for ${habit.name}`}
              className="inline-flex size-8 items-center justify-center rounded-[9px] text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={onOpen}>
              <Trophy /> Stats and history
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => update.mutate({ id: habit.id, patch: { archived_at: new Date().toISOString() } })}>
              <Archive /> Archive
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              destructive
              onSelect={async () => {
                if (
                  await confirm({
                    title: `Delete "${habit.name}"?`,
                    description: "Its whole history is deleted too. Archive it instead to keep the history.",
                    confirmLabel: "Delete habit",
                    destructive: true,
                  })
                )
                  remove.mutate(habit.id);
              }}
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </motion.li>
  );
}

function ArchivedRow({ habit }: { habit: Habit }) {
  const update = useUpdateHabit();
  return (
    <li style={colorStyle(habit.color)} className="flex items-center gap-3 rounded-[14px] border border-dashed border-line px-4 py-2.5">
      <HabitIcon name={habit.icon} className="size-4 text-c" />
      <span className="flex-1 truncate text-sm text-ink-2">{habit.name}</span>
      <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: habit.id, patch: { archived_at: null } })}>
        <ArchiveRestore /> Restore
      </Button>
    </li>
  );
}

function HabitDetail({
  habit,
  counts,
  stats,
  today,
  weekStartsOn,
  onClose,
  onEdit,
}: {
  habit: Habit | null;
  counts: Map<DateKey, number>;
  stats: HabitStats | null;
  today: DateKey;
  weekStartsOn: 0 | 1;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Dialog open={Boolean(habit)} onOpenChange={(o) => !o && onClose()}>
      {habit && stats ? (
        <DialogContent
          title={habit.name}
          description={habit.description || scheduleLabel(habit.schedule_days, weekStartsOn)}
          size="lg"
          footer={
            <>
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
              <Button variant="secondary" onClick={onEdit}>
                <Pencil /> Edit habit
              </Button>
            </>
          }
        >
          <div style={colorStyle(habit.color)} className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Current streak" value={`${stats.current}`} unit={stats.current === 1 ? "day" : "days"} icon={<Flame className="size-4 text-[var(--c-orange)]" />} />
              <Stat label="Best streak" value={`${stats.best}`} unit={stats.best === 1 ? "day" : "days"} icon={<Trophy className="size-4 text-[var(--c-amber)]" />} />
              <Stat label="Times done" value={`${stats.totalDone}`} unit="total" icon={<Check className="size-4 text-c" />} />
              <Stat
                label="Last 30 days"
                value={stats.rate30 === null ? "New" : `${Math.round(stats.rate30 * 100)}%`}
                unit={stats.rate30 === null ? "" : "of scheduled"}
                icon={<Sparkles className="size-4 text-accent" />}
              />
            </div>
            <div>
              <h3 className="mb-2 text-[13px] font-medium text-ink-2">Last 26 weeks</h3>
              <Heatmap counts={counts} target={habit.target_per_day} habit={habit} today={today} weekStartsOn={weekStartsOn} />
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function Stat({ label, value, unit, icon }: { label: string; value: string; unit: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-[14px] bg-surface-2/70 p-3">
      <div className="flex items-center gap-1.5 text-[12px] text-ink-3">
        {icon}
        {label}
      </div>
      <p className="mt-1 font-display text-[26px] font-semibold leading-none tabular">
        {value} <span className="font-sans text-[12px] font-normal text-ink-3">{unit}</span>
      </p>
    </div>
  );
}

/** GitHub-style grid: one column per week, one cell per day, darker means closer to the target. */
export function Heatmap({
  counts,
  target,
  habit,
  today,
  weekStartsOn,
  weeks = 26,
}: {
  counts: Map<DateKey, number>;
  target: number;
  habit: Pick<Habit, "schedule_days">;
  today: DateKey;
  weekStartsOn: 0 | 1;
  weeks?: number;
}) {
  const start = addDays(startOfWeek(fromDateKey(today), weekStartsOn), -(weeks - 1) * 7);
  const columns = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const labels = weekdayLabels(weekStartsOn, "narrow");
  return (
    <div className="overflow-x-auto pb-1">
      <div className="inline-flex gap-[3px]">
        <div className="mr-1 grid grid-rows-7 gap-[3px] text-[10px] text-ink-3">
          {labels.map((l, i) => (
            <span key={i} className="flex h-3.5 items-center">
              {i % 2 === 0 ? l : ""}
            </span>
          ))}
        </div>
        {columns.map((col, w) => (
          <div key={w} className="grid grid-rows-7 gap-[3px]">
            {col.map((date) => {
              const key = toDateKey(date);
              const future = key > today;
              const c = counts.get(key) ?? 0;
              const level = Math.min(1, c / target);
              const scheduled = isScheduledOn(habit, date);
              return (
                <span
                  key={key}
                  title={future ? undefined : `${shortDate(date, today)}: ${c}/${target}`}
                  className={cn("size-3.5 rounded-[3px]", key === today && "ring-1 ring-ink-3")}
                  style={
                    {
                      background: future
                        ? "transparent"
                        : level > 0
                          ? `color-mix(in oklab, var(--c) ${25 + level * 75}%, transparent)`
                          : scheduled
                            ? "var(--surface-3)"
                            : "color-mix(in oklab, var(--surface-3) 45%, transparent)",
                    } as CSSProperties
                  }
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
