import { addDays, addMonths, addWeeks, isValid } from "date-fns";
import type { Priority } from "@/lib/database.types";
import { fromDateKey, toDateKey, type DateKey } from "@/lib/dates";

export type ParsedTask = {
  title: string;
  dueDate: DateKey | null;
  priority: Priority | null;
  /** Raw "#list" token without the hash, still to be matched against the user's lists. */
  listToken: string | null;
  /** The pieces of text that were recognised, for showing chips while typing. */
  matches: { kind: "date" | "priority" | "list"; text: string }[];
};

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4,
  jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

const PRIORITIES: Record<string, Priority> = {
  "!high": 3, "!h": 3, "!urgent": 3, "!3": 3,
  "!medium": 2, "!med": 2, "!m": 2, "!2": 2,
  "!low": 1, "!l": 1, "!1": 1,
};

const WD = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join("|");
const MO = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

/** Dates without a year roll into next year once they are more than a week in the past. */
function withYear(today: Date, month: number, day: number, year?: number): Date | null {
  const make = (y: number) => {
    const d = new Date(y, month, day);
    return d.getMonth() === month && d.getDate() === day ? d : null;
  };
  if (year !== undefined) return make(year < 100 ? 2000 + year : year);
  const candidate = make(today.getFullYear());
  if (!candidate) return null;
  if (candidate < addDays(today, -7)) return make(today.getFullYear() + 1);
  return candidate;
}

function nextWeekday(today: Date, weekday: number, includeToday: boolean): Date {
  let diff = (weekday - today.getDay() + 7) % 7;
  if (diff === 0 && !includeToday) diff = 7;
  return addDays(today, diff);
}

type DateRule = { re: RegExp; resolve: (m: RegExpExecArray, today: Date, monthFirst: boolean) => Date | null };

const DATE_RULES: DateRule[] = [
  { re: /\b(?:today|tod|tonight)\b/i, resolve: (_, t) => t },
  { re: /\b(?:tomorrow|tmrw|tmr)\b/i, resolve: (_, t) => addDays(t, 1) },
  { re: /\bnext week\b/i, resolve: (_, t) => addWeeks(t, 1) },
  { re: /\bnext month\b/i, resolve: (_, t) => addMonths(t, 1) },
  {
    re: /\bin (\d{1,3}) (day|days|week|weeks|month|months)\b/i,
    resolve: (m, t) => {
      const n = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (unit.startsWith("day")) return addDays(t, n);
      if (unit.startsWith("week")) return addWeeks(t, n);
      return addMonths(t, n);
    },
  },
  { re: new RegExp(`\\bnext (${WD})\\b`, "i"), resolve: (m, t) => nextWeekday(t, WEEKDAYS[m[1].toLowerCase()], false) },
  { re: /\b(\d{4})-(\d{2})-(\d{2})\b/, resolve: (m, t) => withYear(t, Number(m[2]) - 1, Number(m[3]), Number(m[1])) },
  {
    // 25.12 or 25.12.2026 (day first, as used across most of Europe). A two-digit
    // month is required so "read 1.5 chapters" is not read as a date.
    re: /\b(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?\b/,
    resolve: (m, t) => withYear(t, Number(m[2]) - 1, Number(m[1]), m[3] ? Number(m[3]) : undefined),
  },
  {
    // 12/25 or 25/12: the locale decides which number is the month ("1/2 cup" is ignored)
    re: /\b(\d{1,2})\/(\d{2})(?:\/(\d{2,4}))?\b/,
    resolve: (m, t, monthFirst) => {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const [month, day] = monthFirst ? [a, b] : [b, a];
      return withYear(t, month - 1, day, m[3] ? Number(m[3]) : undefined);
    },
  },
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MO})\\b`, "i"),
    resolve: (m, t) => withYear(t, MONTHS[m[2].toLowerCase()], Number(m[1])),
  },
  {
    re: new RegExp(`\\b(${MO}) (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i"),
    resolve: (m, t) => withYear(t, MONTHS[m[1].toLowerCase()], Number(m[2])),
  },
  { re: new RegExp(`\\b(${WD})\\b`, "i"), resolve: (m, t) => nextWeekday(t, WEEKDAYS[m[1].toLowerCase()], true) },
];

/**
 * Reads due dates, priorities and lists out of a quick-add line:
 *   "Essay draft fri !high #school"  ->  title "Essay draft", Friday, high, list "school"
 */
export function parseTaskInput(
  input: string,
  today: DateKey,
  options: { monthFirst?: boolean; ignore?: ReadonlySet<"date" | "priority" | "list"> } = {},
): ParsedTask {
  const ignore = options.ignore ?? new Set();
  const todayDate = fromDateKey(today);
  const matches: ParsedTask["matches"] = [];
  let text = ` ${input} `;
  let priority: Priority | null = null;
  let listToken: string | null = null;
  let dueDate: DateKey | null = null;

  text = text.replace(/(^|\s)(![a-z0-9]+)(?=\s)/gi, (whole, lead: string, token: string) => {
    const p = PRIORITIES[token.toLowerCase()];
    if (p === undefined || priority !== null || ignore.has("priority")) return whole;
    priority = p;
    matches.push({ kind: "priority", text: token });
    return lead;
  });

  text = text.replace(/(^|\s)#([\p{L}\p{N}_-]{1,60})(?=\s)/gu, (whole, lead: string, name: string) => {
    if (listToken !== null || ignore.has("list")) return whole;
    listToken = name;
    matches.push({ kind: "list", text: `#${name}` });
    return lead;
  });

  for (const rule of ignore.has("date") ? [] : DATE_RULES) {
    const m = rule.re.exec(text);
    if (!m) continue;
    const date = rule.resolve(m, todayDate, options.monthFirst ?? false);
    if (!date || !isValid(date)) continue;
    dueDate = toDateKey(date);
    matches.push({ kind: "date", text: m[0] });
    // Drop the date together with a connecting word in front of it ("due", "on", "by").
    const before = text.slice(0, m.index).replace(/\s(?:due|on|by)\s*$/i, " ");
    text = before + text.slice(m.index + m[0].length);
    break;
  }

  const title = text.replace(/\s+/g, " ").trim();
  return {
    title: title.length > 0 ? title : input.trim(),
    dueDate,
    priority,
    listToken,
    matches,
  };
}
