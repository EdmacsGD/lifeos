import {

  addDays,
  differenceInCalendarDays,
  format,
  isValid,
  parse,
  startOfWeek as dfStartOfWeek,
} from "date-fns";

/** European style everywhere: 24-hour clock and day before month ("11 Dec", "15:14"). */
export const LOCALE = "en-GB";

/**
 * Dates without a time ("2026-12-10") are stored as plain strings called date keys.
 * They are always interpreted in the viewer's local time zone, which is what people
 * mean by "due Friday".
 */
export type DateKey = string;

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: unknown): value is DateKey {
  if (typeof value !== "string" || !KEY_RE.test(value)) return false;
  return isValid(fromDateKey(value));
}

export function toDateKey(date: Date): DateKey {
  return format(date, "yyyy-MM-dd");
}

export function fromDateKey(key: DateKey): Date {
  return parse(key, "yyyy-MM-dd", new Date(2000, 0, 1));
}

export function todayKey(): DateKey {
  return toDateKey(new Date());
}

export function addDaysToKey(key: DateKey, days: number): DateKey {
  return toDateKey(addDays(fromDateKey(key), days));
}

export function daysBetween(fromKey: DateKey, toKey: DateKey): number {
  return differenceInCalendarDays(fromDateKey(toKey), fromDateKey(fromKey));
}

export function startOfWeek(date: Date, weekStartsOn: 0 | 1): Date {
  return dfStartOfWeek(date, { weekStartsOn });
}

/** The 7 date keys of the week containing `key`. */
export function weekKeys(key: DateKey, weekStartsOn: 0 | 1): DateKey[] {
  const start = startOfWeek(fromDateKey(key), weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => toDateKey(addDays(start, i)));
}

/** Weekday names in display order, starting at the user's first day of the week. */
export function weekdayLabels(weekStartsOn: 0 | 1, style: "narrow" | "short" = "short"): string[] {
  const fmt = new Intl.DateTimeFormat(LOCALE, { weekday: style });
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + ((i + weekStartsOn) % 7))));
}

export type DueTone = "overdue" | "today" | "soon" | "later" | "none";

/** Human label for a due date relative to today: Today, Tomorrow, Fri, 12 Dec... */
/** "15:00:00" -> "15:00". */
export function shortTime(time: string | null | undefined): string | null {
  return time ? time.slice(0, 5) : null;
}

export function describeDue(key: DateKey | null, today: DateKey, time?: string | null): { label: string; tone: DueTone } {
  const due = describeDueDate(key, today);
  const t = shortTime(time);
  return t && key ? { ...due, label: `${due.label}, ${t}` } : due;
}

function describeDueDate(key: DateKey | null, today: DateKey): { label: string; tone: DueTone } {
  if (!key) return { label: "No date", tone: "none" };
  const diff = daysBetween(today, key);
  if (diff === 0) return { label: "Today", tone: "today" };
  if (diff === 1) return { label: "Tomorrow", tone: "soon" };
  if (diff === -1) return { label: "Yesterday", tone: "overdue" };
  const date = fromDateKey(key);
  if (diff < 0) return { label: shortDate(date, today), tone: "overdue" };
  if (diff < 7) {
    return { label: new Intl.DateTimeFormat(LOCALE, { weekday: "short" }).format(date), tone: "soon" };
  }
  return { label: shortDate(date, today), tone: "later" };
}

export function shortDate(date: Date, today?: DateKey): string {
  const sameYear = today ? today.slice(0, 4) === toDateKey(date).slice(0, 4) : true;
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}

export function longDate(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" }).format(date);
}

export function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" }).format(date);
}

export function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** "1 h 5 min", "25 min", "40 s". */
export function durationLabel(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s === 0) return "0 min";
  if (s < 60) return `${s} s`;
  const minutes = Math.round(s / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function hoursLabel(totalSeconds: number): string {
  const hours = totalSeconds / 3600;
  if (hours < 1) return `${Math.round(totalSeconds / 60)} min`;
  return `${hours.toFixed(hours < 10 ? 1 : 0).replace(/\.0$/, "")} h`;
}

export function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** "HH:mm" for <input type="time">. */
export function toTimeInput(date: Date): string {
  return format(date, "HH:mm");
}

/** Combines a date key and "HH:mm" into a local Date. */
export function combineDateTime(key: DateKey, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  const d = fromDateKey(key);
  d.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
  return d;
}

/**
 * All-day events are stored at 00:00 UTC of their date. Reading them back through
 * the UTC parts gives the same calendar day for every viewer, in any time zone.
 */
export function allDayToLocal(iso: string): Date {
  const d = new Date(iso);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function localKeyToAllDayIso(key: DateKey): string {
  return `${key}T00:00:00.000Z`;
}

/** Today's date key in a named IANA time zone (used on the server). */
export function dateKeyInZone(date: Date, timeZone: string): DateKey {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Converts a wall-clock time in `timeZone` ("2026-12-11T15:00") to a UTC instant.
 * Two passes handle daylight-saving transitions.
 */
export function zonedWallTimeToUtc(local: string, timeZone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(local);
  if (!match) throw new Error(`Invalid date: ${local}`);
  const [, y, mo, d, h = "00", mi = "00"] = match;
  const asUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  let guess = asUtc;
  for (let i = 0; i < 2; i++) {
    guess = asUtc - zoneOffsetMs(new Date(guess), timeZone);
  }
  return new Date(guess);
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(instant);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return wall - Math.floor(instant.getTime() / 1000) * 1000;
  } catch {
    return 0;
  }
}

/** Formats an instant as wall-clock "YYYY-MM-DD HH:mm" in a time zone (for the AI). */
export function formatInZone(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}
