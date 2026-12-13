import { buildEmail, groupByUser, timeUntil, type ReminderRow } from "../../../supabase/functions/send-reminders/email";
import { degrees, describeWeather, parseForecast } from "@/lib/weather";
import { sharedSummary } from "@/lib/shared";
import { describe, expect, it } from "vitest";
import type { CalendarEvent, Habit } from "@/lib/database.types";
import { layoutDay } from "@/lib/calendar-layout";
import { allDayToLocal, dateKeyInZone, describeDue, durationLabel, localKeyToAllDayIso, toDateKey, zonedWallTimeToUtc } from "@/lib/dates";
import { goalProgress } from "@/lib/goals";
import { parseAmount } from "@/lib/money";
import { expandOccurrences } from "@/lib/recurrence";
import { habitStats } from "@/lib/streaks";
import { parseTaskInput } from "@/lib/task-parser";

// Thursday 10 December 2026
const TODAY = "2026-12-10";

describe("parseTaskInput", () => {
  it("reads date, priority and list", () => {
    const r = parseTaskInput("Essay draft fri !high #school", TODAY);
    expect(r).toMatchObject({ title: "Essay draft", dueDate: "2026-12-11", priority: 3, listToken: "school" });
  });
  it("drops connecting words before the date", () => {
    expect(parseTaskInput("Pay phone bill due tomorrow", TODAY)).toMatchObject({ title: "Pay phone bill", dueDate: "2026-12-11" });
    expect(parseTaskInput("Call grandma on sunday", TODAY)).toMatchObject({ title: "Call grandma", dueDate: "2026-12-13" });
  });
  it("treats today's weekday as today and 'next' as the following one", () => {
    expect(parseTaskInput("Gym thursday", TODAY).dueDate).toBe("2026-12-10");
    expect(parseTaskInput("Gym next thursday", TODAY).dueDate).toBe("2026-12-17");
  });
  it("understands relative and explicit dates", () => {
    expect(parseTaskInput("Return book in 3 days", TODAY).dueDate).toBe("2026-12-13");
    expect(parseTaskInput("Party 31.12", TODAY).dueDate).toBe("2026-12-31");
    expect(parseTaskInput("Dentist 2027-01-15", TODAY).dueDate).toBe("2027-01-15");
    expect(parseTaskInput("Concert 14 jan", TODAY).dueDate).toBe("2027-01-14");
    expect(parseTaskInput("Trip march 3rd", TODAY).dueDate).toBe("2027-03-03");
  });
  it("respects day/month order for slashes", () => {
    expect(parseTaskInput("Exam 05/01", TODAY).dueDate).toBe("2027-01-05");
    expect(parseTaskInput("Exam 01/05", TODAY, { monthFirst: true }).dueDate).toBe("2027-01-05");
  });
  it("ignores look-alikes", () => {
    const r = parseTaskInput("Read 1.5 chapters and add 1/2 cup sugar!", TODAY);
    expect(r).toMatchObject({ dueDate: null, priority: null, title: "Read 1.5 chapters and add 1/2 cup sugar!" });
    expect(parseTaskInput("Invalid 31.02", TODAY).dueDate).toBeNull();
  });
  it("keeps the text when only a date was typed", () => {
    expect(parseTaskInput("tomorrow", TODAY)).toMatchObject({ title: "tomorrow", dueDate: "2026-12-11" });
  });
  it("can ignore a recognised part", () => {
    const r = parseTaskInput("SAT practice sat", TODAY, { ignore: new Set(["date"]) });
    expect(r).toMatchObject({ title: "SAT practice sat", dueDate: null });
  });
  it("handles empty input", () => {
    expect(parseTaskInput("   ", TODAY)).toMatchObject({ title: "", dueDate: null, priority: null, listToken: null });
  });
});

function event(partial: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: "e1", user_id: "u", title: "Event", description: "", location: "", color: "blue",
    starts_at: "2026-12-07T08:00:00.000Z", ends_at: "2026-12-07T09:00:00.000Z",
    all_day: false, recurrence: "none", recurrence_until: null,
    created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
    ...partial,
  };
}

describe("expandOccurrences", () => {
  const weekStart = new Date(2026, 11, 7); // Mon 7 Dec, local
  const weekEnd = new Date(2026, 11, 14);

  it("returns a single event inside the range", () => {
    expect(expandOccurrences([event({})], weekStart, weekEnd)).toHaveLength(1);
  });
  it("expands weekdays and skips the weekend", () => {
    const occ = expandOccurrences([event({ recurrence: "weekdays" })], weekStart, weekEnd);
    expect(occ.map((o) => o.start.getDay())).toEqual([1, 2, 3, 4, 5]);
  });
  it("stops at recurrence_until (inclusive)", () => {
    const occ = expandOccurrences([event({ recurrence: "daily", recurrence_until: "2026-12-09" })], weekStart, weekEnd);
    expect(occ.map((o) => toDateKey(o.start))).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
  });
  it("keeps local wall-clock time across a DST change", () => {
    // 09:00 Oslo time in winter is 08:00Z. In summer the same wall time is 07:00Z.
    const occ = expandOccurrences([event({ recurrence: "weekly" })], new Date(2027, 5, 1), new Date(2027, 5, 8));
    expect(occ).toHaveLength(1);
    expect(occ[0].start.getHours()).toBe(9);
    expect(occ[0].start.toISOString()).toBe("2027-06-07T07:00:00.000Z");
  });
  it("expands in another time zone when asked (server side)", () => {
    // 09:00 in New York in winter is 14:00Z. In summer the same wall time is 13:00Z.
    const ev = event({ recurrence: "weekly", starts_at: "2026-12-07T14:00:00.000Z", ends_at: "2026-12-07T15:00:00.000Z" });
    const occ = expandOccurrences([ev], new Date("2027-06-01T00:00:00Z"), new Date("2027-06-08T00:00:00Z"), "America/New_York");
    expect(occ).toHaveLength(1);
    expect(new Date(occ[0].start.getTime()).toISOString()).toBe("2027-06-07T13:00:00.000Z");
  });
  it("finds occurrences of very old daily events quickly", () => {
    const occ = expandOccurrences(
      [event({ recurrence: "daily", starts_at: "2016-01-01T08:00:00Z", ends_at: "2016-01-01T09:00:00Z" })],
      weekStart,
      weekEnd,
    );
    expect(occ).toHaveLength(7);
  });
  it("clamps monthly events to the end of short months", () => {
    const occ = expandOccurrences(
      [event({ recurrence: "monthly", starts_at: "2027-01-31T10:00:00Z", ends_at: "2027-01-31T11:00:00Z" })],
      new Date(2027, 1, 1),
      new Date(2027, 2, 1),
    );
    expect(occ.map((o) => toDateKey(o.start))).toEqual(["2027-02-28"]);
  });
  it("treats all-day events as floating dates spanning their days", () => {
    const occ = expandOccurrences(
      [event({ all_day: true, starts_at: localKeyToAllDayIso("2026-12-12"), ends_at: localKeyToAllDayIso("2026-12-13") })],
      weekStart,
      weekEnd,
    );
    expect(toDateKey(occ[0].start)).toBe("2026-12-12");
    expect(toDateKey(occ[0].end)).toBe("2026-12-14");
    expect(toDateKey(allDayToLocal("2026-12-12T00:00:00.000Z"))).toBe("2026-12-12");
  });
});

describe("layoutDay", () => {
  const day = new Date(2026, 11, 10);
  const at = (h: number, m = 0) => new Date(2026, 11, 10, h, m);
  it("puts overlapping items side by side and separate ones full width", () => {
    const res = layoutDay(
      [
        { key: "a", start: at(9), end: at(10) },
        { key: "b", start: at(9, 30), end: at(11) },
        { key: "c", start: at(13), end: at(14) },
      ],
      day,
    );
    const byKey = Object.fromEntries(res.map((r) => [r.item.key, r]));
    expect(byKey.a.width).toBe(0.5);
    expect(byKey.b.left).toBe(0.5);
    expect(byKey.c.width).toBe(1);
    expect(byKey.a.top).toBe(540);
  });
  it("reuses a column once it is free", () => {
    const res = layoutDay(
      [
        { key: "a", start: at(9), end: at(12) },
        { key: "b", start: at(9), end: at(10) },
        { key: "c", start: at(10), end: at(11) },
      ],
      day,
    );
    const byKey = Object.fromEntries(res.map((r) => [r.item.key, r]));
    expect(byKey.c.left).toBe(byKey.b.left);
    expect(byKey.a.width).toBe(0.5);
  });
  it("clips items that start the day before", () => {
    const res = layoutDay([{ key: "a", start: new Date(2026, 11, 9, 22), end: at(1) }], day);
    expect(res[0]).toMatchObject({ top: 0, height: 60 });
  });
});

function habit(partial: Partial<Habit> = {}): Habit {
  return {
    id: "h", user_id: "u", goal_id: null, name: "Read", description: "", icon: "book", color: "green",
    target_per_day: 1, unit: "", schedule_days: [0, 1, 2, 3, 4, 5, 6], archived_at: null, position: 0,
    created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", ...partial,
  };
}

describe("habitStats", () => {
  const logs = (...keys: string[]) => new Map(keys.map((k) => [k, 1]));
  it("does not break the streak while today is still open", () => {
    const s = habitStats(habit(), logs("2026-12-07", "2026-12-08", "2026-12-09"), TODAY);
    expect(s).toMatchObject({ current: 3, doneToday: false });
  });
  it("counts today once done", () => {
    expect(habitStats(habit(), logs("2026-12-09", "2026-12-10"), TODAY).current).toBe(2);
  });
  it("breaks on a missed scheduled day", () => {
    const s = habitStats(habit(), logs("2026-12-05", "2026-12-06", "2026-12-08", "2026-12-09"), TODAY);
    expect(s.current).toBe(2);
    expect(s.best).toBe(2);
  });
  it("skips days the habit is not scheduled", () => {
    // Mon, Wed, Fri habit. Done Fri 4, Mon 7, Wed 9. Thursday 10 is unscheduled.
    const s = habitStats(habit({ schedule_days: [1, 3, 5] }), logs("2026-12-04", "2026-12-07", "2026-12-09"), TODAY);
    expect(s.current).toBe(3);
    expect(s.scheduledToday).toBe(false);
  });
  it("respects a daily target", () => {
    const counts = new Map([["2026-12-09", 8], ["2026-12-10", 5]]);
    const s = habitStats(habit({ target_per_day: 8 }), counts, TODAY);
    expect(s).toMatchObject({ current: 1, doneToday: false, totalDone: 1 });
  });
  it("returns zeros for a new habit", () => {
    const s = habitStats(habit({ created_at: "2026-12-10T08:00:00Z" }), new Map(), TODAY);
    expect(s).toMatchObject({ current: 0, best: 0, totalDone: 0, rate30: null });
  });
});

describe("parseAmount", () => {
  it.each([
    ["12,50", 12.5],
    ["12.5", 12.5],
    ["1 234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1.234,56", 1234.56],
    ["1,234", 1234],
    ["€ 7", 7],
    ["0.1", 0.1],
  ])("parses %s", (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });
  it.each(["", "abc", "0", "-5", "0,00"])("rejects %s", (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe("dates", () => {
  it("describes due dates relative to today", () => {
    expect(describeDue("2026-12-10", TODAY)).toMatchObject({ label: "Today", tone: "today" });
    expect(describeDue("2026-12-09", TODAY)).toMatchObject({ tone: "overdue" });
    expect(describeDue("2026-12-11", TODAY)).toMatchObject({ label: "Tomorrow" });
    expect(describeDue(null, TODAY).tone).toBe("none");
  });
  it("converts wall-clock times in a zone to UTC, also across DST", () => {
    expect(zonedWallTimeToUtc("2026-12-11T15:00", "Europe/Oslo").toISOString()).toBe("2026-12-11T14:00:00.000Z");
    expect(zonedWallTimeToUtc("2027-07-01T15:00", "Europe/Oslo").toISOString()).toBe("2027-07-01T13:00:00.000Z");
    expect(zonedWallTimeToUtc("2026-12-11T15:00", "America/New_York").toISOString()).toBe("2026-12-11T20:00:00.000Z");
  });
  it("gets today's date in a zone", () => {
    expect(dateKeyInZone(new Date("2026-12-10T23:30:00Z"), "Europe/Riga")).toBe("2026-12-11");
    expect(dateKeyInZone(new Date("2026-12-10T23:30:00Z"), "Not/AZone")).toBe("2026-12-10");
  });
});

describe("goalProgress", () => {
  const base = { status: "active" as const, start_value: 0, current_value: 0, target_value: null };
  it("handles counting up and down", () => {
    expect(goalProgress({ ...base, progress_type: "numeric", current_value: 5, target_value: 10 })).toBe(0.5);
    expect(goalProgress({ ...base, progress_type: "numeric", start_value: 80, current_value: 77.5, target_value: 75 })).toBe(0.5);
    expect(goalProgress({ ...base, progress_type: "numeric", current_value: 15, target_value: 10 })).toBe(1);
  });
  it("uses milestones", () => {
    expect(goalProgress({ ...base, progress_type: "milestones" }, [{ completed_at: "x" }, { completed_at: null }])).toBe(0.5);
    expect(goalProgress({ ...base, progress_type: "milestones" }, [])).toBe(0);
  });
});

describe("durationLabel", () => {
  it("shows zero as minutes, not seconds", () => {
    expect(durationLabel(0)).toBe("0 min");
    expect(durationLabel(45)).toBe("45 s");
    expect(durationLabel(30 * 60)).toBe("30 min");
    expect(durationLabel(90 * 60)).toBe("1 h 30 min");
  });
});

describe("sharedSummary", () => {
  const members = [
    { user_id: "mom", share: 60 },
    { user_id: "dad", share: 40 },
  ];
  const exp = (paid_by: string, amount: number) => ({ kind: "expense" as const, paid_by, paid_to: null, amount });

  it("splits 50/50 and says who owes whom", () => {
    const s = sharedSummary("equal", members, [exp("mom", 100), exp("dad", 20)]);
    expect(s.total).toBe(120);
    expect(s.spent.get("mom")).toBe(100);
    expect(s.balance.get("mom")).toBe(40);
    expect(s.owed).toEqual({ from: "dad", to: "mom", amount: 40 });
  });

  it("uses custom shares", () => {
    const s = sharedSummary("custom", members, [exp("dad", 100)]);
    // Mom should carry 60, she paid nothing: she owes Dad 60.
    expect(s.owed).toEqual({ from: "mom", to: "dad", amount: 60 });
  });

  it("settlements bring the balance to zero", () => {
    const s = sharedSummary("equal", members, [
      exp("mom", 100),
      { kind: "settlement", paid_by: "dad", paid_to: "mom", amount: 50 },
    ]);
    expect(s.balance.get("mom")).toBe(0);
    expect(s.owed).toBeNull();
    expect(s.total).toBe(100);
  });

  it("shows no debt when splitting is off, or with one parent", () => {
    expect(sharedSummary("none", members, [exp("mom", 80)]).owed).toBeNull();
    expect(sharedSummary("equal", [members[0]], [exp("mom", 80)]).owed).toBeNull();
  });

  it("handles cents without float drift", () => {
    const s = sharedSummary("equal", members, [exp("mom", 0.1), exp("mom", 0.2)]);
    expect(s.total).toBe(0.3);
    expect(s.owed).toEqual({ from: "dad", to: "mom", amount: 0.15 });
  });
});

describe("weather", () => {
  it("names WMO codes in plain words", () => {
    expect(describeWeather(63)).toEqual({ kind: "rain", label: "Raining" });
    expect(describeWeather(0).kind).toBe("clear");
    expect(describeWeather(73).label).toBe("Snowing");
    expect(describeWeather(96).kind).toBe("thunder");
    expect(describeWeather(42).label).toBe("Unknown");
  });

  it("starts the hour list at the current hour", () => {
    const hours = Array.from({ length: 48 }, (_, i) => `2026-12-${12 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`);
    const w = parseForecast({
      current: { time: "2026-12-12T09:45", temperature_2m: 3.4, apparent_temperature: -0.4, weather_code: 61, is_day: 1, wind_speed_10m: 5.2 },
      hourly: { time: hours, temperature_2m: hours.map((_, i) => i), weather_code: hours.map(() => 3), precipitation_probability: hours.map(() => 50) },
      daily: { temperature_2m_max: [5, 6], temperature_2m_min: [1, 0], precipitation_probability_max: [80, 20] },
    });
    expect(w.hours[0]).toEqual({ time: "09:00", temperature: 3.4, code: 61, rainChance: 50 });
    expect(w.hours[1]).toEqual({ time: "10:00", temperature: 10, code: 3, rainChance: 50 });
    expect(w.hours).toHaveLength(6);
    expect(w.rainChance).toBe(80);
    expect(degrees(w.feelsLike)).toBe("0°");
  });
});

describe("reminder emails", () => {
  const row = (over: Partial<ReminderRow>): ReminderRow => ({
    user_id: "u1",
    email: "ola@example.com",
    time_zone: "Europe/Oslo",
    kind: "task",
    ref: "task:1",
    title: "Dentist",
    due_at: "2026-12-14T14:00:00Z",
    items: null,
    ...over,
  });
  const now = new Date("2026-12-14T13:05:00Z");

  it("names one task with its local time", () => {
    const mail = buildEmail([row({})], now, "https://app.test");
    expect(mail.to).toBe("ola@example.com");
    expect(mail.subject).toBe("Reminder: Dentist at 15:00");
    expect(mail.text).toContain("Task: Dentist, 15:00 (in 55 min)");
  });

  it("escapes titles in the HTML", () => {
    const mail = buildEmail([row({ title: "<b>x</b> & co" })], now, "https://app.test");
    expect(mail.html).toContain("&lt;b&gt;x&lt;/b&gt; &amp; co");
    expect(mail.html).not.toContain("<b>x</b>");
  });

  it("puts the morning list and timed items in one email", () => {
    const mail = buildEmail([row({}), row({ kind: "morning", ref: "morning:1", title: null, items: ["Buy milk", "Homework"] })], now, "https://app.test");
    expect(mail.subject).toBe("Reminder: 2 things coming up");
    expect(mail.text).toContain("- Homework");
    expect(buildEmail([row({ kind: "morning", title: null, items: ["Buy milk", "Homework"] })], now, "x").subject).toBe("Today: 2 tasks to do");
  });

  it("groups by person and formats the wait", () => {
    expect(groupByUser([row({}), row({ user_id: "u2" }), row({ ref: "task:2" })]).map((g) => g.length)).toEqual([2, 1]);
    expect(timeUntil("2026-12-14T15:10:00Z", now)).toBe("in 2 h 5 min");
    expect(timeUntil("2026-12-14T13:00:00Z", now)).toBe("now");
  });
});
