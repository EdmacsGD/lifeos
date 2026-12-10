import { addDays } from "date-fns";
import type { Habit } from "@/lib/database.types";
import { fromDateKey, toDateKey, type DateKey } from "@/lib/dates";

export type HabitStats = {
  current: number;
  best: number;
  totalDone: number;
  /** Share of scheduled days completed in the last 30 days (0..1), or null with no scheduled days yet. */
  rate30: number | null;
  doneToday: boolean;
  scheduledToday: boolean;
};

export function isScheduledOn(habit: Pick<Habit, "schedule_days">, date: Date) {
  return habit.schedule_days.includes(date.getDay());
}

/**
 * Streaks count scheduled days in a row where the count reached the daily target.
 * Unscheduled days are skipped (they neither break nor extend a streak). Today only
 * counts once it is done, and an unfinished today never breaks the streak.
 */
export function habitStats(
  habit: Pick<Habit, "schedule_days" | "target_per_day" | "created_at">,
  counts: ReadonlyMap<DateKey, number>,
  today: DateKey,
): HabitStats {
  const target = Math.max(1, habit.target_per_day);
  const isDone = (key: DateKey) => (counts.get(key) ?? 0) >= target;

  // History starts at creation, or earlier if past days were logged afterwards.
  let firstKey = toDateKey(new Date(habit.created_at));
  for (const [key, count] of counts) if (count > 0 && key < firstKey) firstKey = key;
  if (firstKey > today) firstKey = today;

  const todayDate = fromDateKey(today);
  const scheduledToday = isScheduledOn(habit, todayDate);
  const doneToday = isDone(today);

  // Current streak, walking backwards from today.
  let current = 0;
  let cursor = todayDate;
  for (let i = 0; i < 3660; i++) {
    const key = toDateKey(cursor);
    if (key < firstKey) break;
    if (isScheduledOn(habit, cursor)) {
      if (isDone(key)) current++;
      else if (key !== today) break;
    } else if (isDone(key)) {
      // Doing a habit on an off day is a bonus: it counts, and never breaks anything.
      current++;
    }
    cursor = addDays(cursor, -1);
  }

  // Best streak and totals, walking forwards.
  let best = 0;
  let run = 0;
  let totalDone = 0;
  cursor = fromDateKey(firstKey);
  for (let i = 0; i < 3660; i++) {
    const key = toDateKey(cursor);
    if (key > today) break;
    const done = isDone(key);
    if (done) totalDone++;
    if (isScheduledOn(habit, cursor)) {
      if (done) run++;
      else if (key !== today) run = 0;
    } else if (done) {
      run++;
    }
    best = Math.max(best, run);
    cursor = addDays(cursor, 1);
  }

  // 30-day completion rate over scheduled days (today only once done).
  let scheduled = 0;
  let completed = 0;
  cursor = todayDate;
  for (let i = 0; i < 30; i++) {
    const key = toDateKey(cursor);
    if (key < firstKey) break;
    if (isScheduledOn(habit, cursor) && (key !== today || isDone(key))) {
      scheduled++;
      if (isDone(key)) completed++;
    }
    cursor = addDays(cursor, -1);
  }

  return {
    current,
    best: Math.max(best, current),
    totalDone,
    rate30: scheduled === 0 ? null : completed / scheduled,
    doneToday,
    scheduledToday,
  };
}
