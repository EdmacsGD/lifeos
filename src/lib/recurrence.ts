import { TZDate } from "@date-fns/tz";
import { addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, differenceInCalendarMonths } from "date-fns";
import type { CalendarEvent, Recurrence } from "@/lib/database.types";
import { allDayToLocal, fromDateKey, toDateKey } from "@/lib/dates";

export type Occurrence = {
  /** Unique per occurrence: event id plus the occurrence start. */
  key: string;
  event: CalendarEvent;
  start: Date;
  /** Exclusive end. For all-day events: midnight after the last day. */
  end: Date;
  allDay: boolean;
};

const MAX_OCCURRENCES = 1000;

/**
 * Start and exclusive end of the event's first occurrence, in the viewer's local
 * time zone, or in `timeZone` when given (the server uses this, since its own clock
 * runs in UTC).
 */
export function eventBounds(
  event: Pick<CalendarEvent, "starts_at" | "ends_at" | "all_day">,
  timeZone?: string,
): { start: Date; end: Date } {
  if (event.all_day) {
    const floating = (iso: string) => {
      if (!timeZone) return allDayToLocal(iso);
      const d = new Date(iso);
      return new TZDate(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), timeZone);
    };
    const start = floating(event.starts_at);
    const lastDay = floating(event.ends_at);
    return { start, end: addDays(lastDay < start ? start : lastDay, 1) };
  }
  const start = timeZone ? new TZDate(new Date(event.starts_at).getTime(), timeZone) : new Date(event.starts_at);
  const end = timeZone ? new TZDate(new Date(event.ends_at).getTime(), timeZone) : new Date(event.ends_at);
  return { start, end: end < start ? start : end };
}

function step(start: Date, rule: Recurrence, n: number): Date {
  switch (rule) {
    case "daily":
    case "weekdays":
      return addDays(start, n);
    case "weekly":
      return addWeeks(start, n);
    case "monthly":
      return addMonths(start, n);
    case "yearly":
      return addYears(start, n);
    default:
      return start;
  }
}

/** First step index worth checking, so old recurring events do not loop from their start. */
function firstIndex(start: Date, rule: Recurrence, rangeStart: Date, durationDays: number): number {
  if (rangeStart <= start) return 0;
  const days = differenceInCalendarDays(rangeStart, start) - durationDays - 1;
  switch (rule) {
    case "daily":
    case "weekdays":
      return Math.max(0, days);
    case "weekly":
      return Math.max(0, Math.floor(days / 7));
    case "monthly":
      return Math.max(0, differenceInCalendarMonths(rangeStart, start) - Math.ceil(durationDays / 28) - 1);
    case "yearly":
      return Math.max(0, rangeStart.getFullYear() - start.getFullYear() - Math.ceil(durationDays / 365) - 1);
    default:
      return 0;
  }
}

/**
 * Every occurrence of `events` that overlaps [rangeStart, rangeEnd), sorted by start.
 * Recurring events keep their local wall-clock time across daylight-saving changes,
 * because date-fns steps in local time.
 */
export function expandOccurrences(
  events: readonly CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date,
  timeZone?: string,
): Occurrence[] {
  const out: Occurrence[] = [];
  for (const event of events) {
    const { start, end } = eventBounds(event, timeZone);
    const duration = end.getTime() - start.getTime();
    const durationDays = Math.max(0, differenceInCalendarDays(end, start));

    if (event.recurrence === "none") {
      if (start < rangeEnd && end > rangeStart) {
        out.push({ key: `${event.id}:${start.getTime()}`, event, start, end, allDay: event.all_day });
      }
      continue;
    }

    const until = event.recurrence_until
      ? timeZone
        ? addDays(new TZDate(Number(event.recurrence_until.slice(0, 4)), Number(event.recurrence_until.slice(5, 7)) - 1, Number(event.recurrence_until.slice(8, 10)), timeZone), 1)
        : addDays(fromDateKey(event.recurrence_until), 1)
      : null;
    let produced = 0;
    for (let n = firstIndex(start, event.recurrence, rangeStart, durationDays); produced < MAX_OCCURRENCES; n++) {
      const occStart = step(start, event.recurrence, n);
      if (occStart >= rangeEnd) break;
      if (until && occStart >= until) break;
      if (event.recurrence === "weekdays") {
        const day = occStart.getDay();
        if (day === 0 || day === 6) continue;
      }
      // Timed events keep their exact duration. All-day events keep their day count.
      const occEnd = event.all_day ? addDays(occStart, Math.max(1, durationDays)) : new Date(occStart.getTime() + duration);
      if (occEnd > rangeStart) {
        out.push({ key: `${event.id}:${occStart.getTime()}`, event, start: occStart, end: occEnd, allDay: event.all_day });
        produced++;
      }
      if (n > 100_000) break;
    }
  }
  out.sort((a, b) => a.start.getTime() - b.start.getTime() || (a.allDay === b.allDay ? 0 : a.allDay ? -1 : 1));
  return out;
}

/** Occurrences that touch the given local day. */
export function occurrencesOnDay(occurrences: readonly Occurrence[], dayKey: string): Occurrence[] {
  const dayStart = fromDateKey(dayKey);
  const dayEnd = addDays(dayStart, 1);
  return occurrences.filter((o) => o.start < dayEnd && o.end > dayStart);
}

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  none: "Does not repeat",
  daily: "Every day",
  weekdays: "Every weekday (Mon to Fri)",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

export function occurrenceDayKey(o: Occurrence) {
  return toDateKey(o.start);
}
