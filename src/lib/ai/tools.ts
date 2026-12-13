import "server-only";

import { TZDate } from "@date-fns/tz";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tool } from "ai";
import { z } from "zod";
import type { CalendarEvent, Database, Goal, GoalMilestone, Habit, HabitLog, Priority, UserSettings } from "@/lib/database.types";
import { addDaysToKey, formatInZone, localKeyToAllDayIso, zonedWallTimeToUtc, type DateKey } from "@/lib/dates";
import { formatGoalValue, goalProgress } from "@/lib/goals";
import { formatMoney } from "@/lib/money";
import { fetchAllRows } from "@/lib/paginate";
import { expandOccurrences } from "@/lib/recurrence";
import { habitStats } from "@/lib/streaks";

type Sb = SupabaseClient<Database>;

export type ToolContext = { sb: Sb; tz: string; today: DateKey; settings: UserSettings };

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const timeHM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm (24 hour)");
const PRIORITY: Record<string, Priority> = { none: 0, low: 1, medium: 2, high: 3 };
const PRIORITY_NAME = ["none", "low", "medium", "high"] as const;

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Turns simple markdown (headings, lists, checklists, paragraphs) into the editor's HTML. */
export function markdownToHtml(md: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | "task" | null = null;
  const closeList = () => {
    if (list) out.push(list === "ol" ? "</ol>" : "</ul>");
    list = null;
  };
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|\W)\*(.+?)\*(?=\W|$)/g, "$1<em>$2</em>")
      .replace(/`(.+?)`/g, "<code>$1</code>");
  for (const raw of md.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      closeList();
    } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      closeList();
      out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    } else if ((m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/))) {
      if (list !== "task") {
        closeList();
        out.push('<ul data-type="taskList">');
        list = "task";
      }
      const checked = m[1].toLowerCase() === "x";
      out.push(`<li data-type="taskItem" data-checked="${checked}"><p>${inline(m[2])}</p></li>`);
    } else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
      if (list !== "ul") {
        closeList();
        out.push("<ul>");
        list = "ul";
      }
      out.push(`<li><p>${inline(m[1])}</p></li>`);
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      if (list !== "ol") {
        closeList();
        out.push("<ol>");
        list = "ol";
      }
      out.push(`<li><p>${inline(m[1])}</p></li>`);
    } else {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return out.join("");
}

export function buildTools(ctx: ToolContext) {
  const { sb, tz, today, settings } = ctx;
  const money = (n: number) => formatMoney(n, settings.currency);
  const local = (iso: string) => formatInZone(new Date(iso), tz);
  const dayStartUtc = (key: DateKey) => zonedWallTimeToUtc(`${key}T00:00`, tz);

  async function eventsBetween(fromKey: DateKey, toKeyExclusive: DateKey) {
    const from = dayStartUtc(fromKey);
    const to = dayStartUtc(toKeyExclusive);
    const qFrom = new Date(from.getTime() - 86_400_000).toISOString();
    const qTo = new Date(to.getTime() + 86_400_000).toISOString();
    const events = check(
      await sb.from("events").select("*").lt("starts_at", qTo).or(`ends_at.gte."${qFrom}",recurrence.neq.none`).limit(1000),
    ) as CalendarEvent[];
    return expandOccurrences(events, from, to, tz).slice(0, 100).map((o) => ({
      event_id: o.event.id,
      title: o.event.title,
      all_day: o.allDay,
      start: o.allDay ? formatInZone(new Date(o.start.getTime()), tz).slice(0, 10) : formatInZone(new Date(o.start.getTime()), tz),
      end: o.allDay ? null : formatInZone(new Date(o.end.getTime()), tz),
      location: o.event.location || undefined,
      repeats: o.event.recurrence === "none" ? undefined : o.event.recurrence,
    }));
  }

  async function findOrCreateList(name: string) {
    const lists = check(await sb.from("task_lists").select("id,name").ilike("name", escapeLike(name.trim()))) as { id: string; name: string }[];
    if (lists[0]) return lists[0];
    return check(await sb.from("task_lists").insert({ name: name.trim().slice(0, 60), color: "slate" }).select("id,name").single()) as { id: string; name: string };
  }

  async function findOrCreateSubject(name: string) {
    const found = check(await sb.from("subjects").select("id,name").ilike("name", escapeLike(name.trim()))) as { id: string; name: string }[];
    if (found[0]) return found[0];
    return check(await sb.from("subjects").insert({ name: name.trim().slice(0, 60) }).select("id,name").single()) as { id: string; name: string };
  }

  async function habitsWithStatus() {
    const habits = check(await sb.from("habits").select("*").is("archived_at", null).order("position")) as Habit[];
    const logs = await fetchAllRows<HabitLog>((a, b) => sb.from("habit_logs").select("*").gte("log_date", addDaysToKey(today, -400)).order("log_date").order("habit_id").range(a, b));
    const byHabit = new Map<string, Map<string, number>>();
    for (const l of logs) {
      if (!byHabit.has(l.habit_id)) byHabit.set(l.habit_id, new Map());
      byHabit.get(l.habit_id)!.set(l.log_date, l.count);
    }
    const weekday = new TZDate(Date.now(), tz).getDay();
    return habits.map((h) => {
      const counts = byHabit.get(h.id) ?? new Map();
      const stats = habitStats(h, counts, today);
      return {
        id: h.id,
        name: h.name,
        scheduled_today: h.schedule_days.includes(weekday),
        done_today: stats.doneToday,
        count_today: counts.get(today) ?? 0,
        target_per_day: h.target_per_day,
        unit: h.unit || undefined,
        current_streak_days: stats.current,
        best_streak_days: stats.best,
      };
    });
  }

  return {
    get_overview: tool({
      description:
        "Snapshot of the user's day: tasks due today and overdue, tasks due this week, today's events, habits, focus time today, this month's spending and study deadlines in the next 7 days. Call this first for planning questions like 'plan my day' or 'what is on today'.",
      inputSchema: z.object({}),
      execute: async () => {
        const weekAhead = addDaysToKey(today, 7);
        const tasks = check(
          await sb
            .from("tasks")
            .select("id,title,due_date,priority")
            .is("completed_at", null)
            .is("parent_id", null)
            .lte("due_date", weekAhead)
            .order("due_date")
            .limit(60),
        ) as { id: string; title: string; due_date: string; priority: Priority }[];
        const undated = check(await sb.from("tasks").select("id").is("completed_at", null).is("parent_id", null).is("due_date", null).limit(1)) as { id: string }[];
        const focus = check(await sb.from("focus_sessions").select("duration_seconds").gte("started_at", dayStartUtc(today).toISOString())) as { duration_seconds: number }[];
        const monthStart = `${today.slice(0, 7)}-01`;
        const spend = check(await sb.from("transactions").select("amount,kind").gte("occurred_on", monthStart).lte("occurred_on", today)) as { amount: number; kind: string }[];
        const deadlines = check(
          await sb.from("study_items").select("id,title,kind,due_date,due_time,status").neq("status", "done").lte("due_date", weekAhead).order("due_date").limit(20),
        ) as { id: string; title: string; kind: string; due_date: string; due_time: string | null }[];
        const spent = spend.filter((t) => t.kind === "expense").reduce((n, t) => n + Number(t.amount), 0);
        const label = (t: { id: string; title: string; due_date: string; priority: Priority }) => ({ id: t.id, title: t.title, due: t.due_date, priority: PRIORITY_NAME[t.priority] });
        return {
          today,
          now_local: formatInZone(new Date(), tz),
          overdue_tasks: tasks.filter((t) => t.due_date < today).map(label),
          tasks_due_today: tasks.filter((t) => t.due_date === today).map(label),
          tasks_due_this_week: tasks.filter((t) => t.due_date > today).map(label),
          has_undated_tasks: undated.length > 0,
          events_today: await eventsBetween(today, addDaysToKey(today, 1)),
          habits: await habitsWithStatus(),
          focus_minutes_today: Math.round(focus.reduce((n, f) => n + f.duration_seconds, 0) / 60),
          daily_focus_goal_minutes: settings.daily_focus_goal_minutes,
          spent_this_month: money(Math.round(spent * 100) / 100),
          monthly_budget: settings.monthly_budget ? money(settings.monthly_budget) : null,
          study_deadlines_next_7_days: deadlines.map((d) => ({ id: d.id, title: d.title, kind: d.kind, due: d.due_date, time: d.due_time?.slice(0, 5) })),
        };
      },
    }),

    list_tasks: tool({
      description: "List the user's tasks. Use filter to choose which ones. Returns ids you can pass to update_task.",
      inputSchema: z.object({
        filter: z.enum(["today", "overdue", "upcoming", "open", "no_date", "completed"]).describe("today = due today, upcoming = due after today, open = all not done"),
        list: z.string().optional().describe("Only tasks in this list (by name)"),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      execute: async ({ filter, list, limit = 40 }) => {
        let q = sb.from("tasks").select("id,title,due_date,priority,list_id,completed_at,notes").is("parent_id", null);
        if (filter === "completed") q = q.not("completed_at", "is", null).order("completed_at", { ascending: false });
        else {
          q = q.is("completed_at", null);
          if (filter === "today") q = q.eq("due_date", today);
          if (filter === "overdue") q = q.lt("due_date", today);
          if (filter === "upcoming") q = q.gt("due_date", today);
          if (filter === "no_date") q = q.is("due_date", null);
          q = q.order("due_date", { ascending: true, nullsFirst: false });
        }
        const lists = check(await sb.from("task_lists").select("id,name")) as { id: string; name: string }[];
        if (list) {
          const match = lists.find((l) => l.name.toLowerCase() === list.toLowerCase());
          if (!match) return { tasks: [], note: `There is no list called "${list}". Lists: ${lists.map((l) => l.name).join(", ") || "none"}.` };
          q = q.eq("list_id", match.id);
        }
        const rows = check(await q.limit(limit)) as { id: string; title: string; due_date: string | null; priority: Priority; list_id: string | null; completed_at: string | null; notes: string }[];
        const names = new Map(lists.map((l) => [l.id, l.name]));
        return {
          tasks: rows.map((t) => ({
            id: t.id,
            title: t.title,
            due: t.due_date,
            priority: PRIORITY_NAME[t.priority],
            list: t.list_id ? names.get(t.list_id) : "Inbox",
            done: Boolean(t.completed_at),
            notes: t.notes ? t.notes.slice(0, 200) : undefined,
          })),
        };
      },
    }),

    create_task: tool({
      description: "Create a task. Resolve relative dates (tomorrow, Friday) to YYYY-MM-DD in the user's time zone first. Give due_time when the user names a time; it needs a due_date.",
      inputSchema: z.object({
        title: z.string().min(1).max(500),
        due_date: dateKey.optional(),
        due_time: timeHM.optional().describe("Time of day, for example 15:00. Email reminders use it."),
        priority: z.enum(["none", "low", "medium", "high"]).optional(),
        list: z.string().max(60).optional().describe("List name. Created if it does not exist."),
        notes: z.string().max(5000).optional(),
      }),
      execute: async ({ title, due_date, due_time, priority, list, notes }) => {
        if (due_time && !due_date) throw new Error("A time needs a due_date too.");
        const l = list ? await findOrCreateList(list) : null;
        const row = check(
          await sb
            .from("tasks")
            .insert({ title: title.trim(), due_date: due_date ?? null, due_time: due_time ?? null, priority: PRIORITY[priority ?? "none"], list_id: l?.id ?? null, notes: notes ?? "" })
            .select("id,title,due_date,due_time")
            .single(),
        ) as { id: string; title: string; due_date: string | null; due_time: string | null };
        return { created: true, id: row.id, title: row.title, due: row.due_date, time: row.due_time?.slice(0, 5) ?? null, list: l?.name ?? "Inbox", link: `/tasks?task=${row.id}` };
      },
    }),

    update_task: tool({
      description: "Change a task: rename, reschedule (due_date null removes the date and time; due_time null removes only the time), change priority, add notes, or mark it done (completed true) or not done.",
      inputSchema: z.object({
        id: z.string().uuid(),
        title: z.string().min(1).max(500).optional(),
        due_date: dateKey.nullable().optional(),
        due_time: timeHM.nullable().optional(),
        priority: z.enum(["none", "low", "medium", "high"]).optional(),
        completed: z.boolean().optional(),
        notes: z.string().max(10000).optional(),
      }),
      execute: async ({ id, title, due_date, due_time, priority, completed, notes }) => {
        const patch: Database["public"]["Tables"]["tasks"]["Update"] = {};
        if (title !== undefined) patch.title = title.trim();
        if (due_date !== undefined) patch.due_date = due_date;
        if (due_time !== undefined) patch.due_time = due_time;
        if (priority !== undefined) patch.priority = PRIORITY[priority];
        if (notes !== undefined) patch.notes = notes;
        if (completed !== undefined) patch.completed_at = completed ? new Date().toISOString() : null;
        const row = check(await sb.from("tasks").update(patch).eq("id", id).select("id,title,due_date,completed_at").maybeSingle()) as {
          id: string;
          title: string;
          due_date: string | null;
          completed_at: string | null;
        } | null;
        if (!row) throw new Error("No task with that id. List tasks first to get the right id.");
        return { updated: true, id: row.id, title: row.title, due: row.due_date, done: Boolean(row.completed_at), link: `/tasks?task=${row.id}` };
      },
    }),

    list_events: tool({
      description: "Calendar events between two dates (inclusive), with repeating events expanded. Times are in the user's time zone.",
      inputSchema: z.object({ from: dateKey, to: dateKey }),
      execute: async ({ from, to }) => {
        if (to < from) throw new Error("'to' must be on or after 'from'.");
        return { events: await eventsBetween(from, addDaysToKey(to, 1)) };
      },
    }),

    create_event: tool({
      description:
        "Add a calendar event. Give start_time for a timed event (end_time defaults to one hour later), or omit it for an all-day event. repeat makes it recurring.",
      inputSchema: z.object({
        title: z.string().min(1).max(200),
        date: dateKey,
        start_time: timeHM.optional(),
        end_time: timeHM.optional(),
        end_date: dateKey.optional().describe("Last day, for multi-day all-day events or events ending on another day"),
        location: z.string().max(200).optional(),
        notes: z.string().max(5000).optional(),
        repeat: z.enum(["none", "daily", "weekdays", "weekly", "monthly", "yearly"]).optional(),
        repeat_until: dateKey.optional(),
      }),
      execute: async ({ title, date, start_time, end_time, end_date, location, notes, repeat, repeat_until }) => {
        let starts_at: string;
        let ends_at: string;
        const allDay = !start_time;
        if (allDay) {
          starts_at = localKeyToAllDayIso(date);
          ends_at = localKeyToAllDayIso(end_date && end_date >= date ? end_date : date);
        } else {
          const start = zonedWallTimeToUtc(`${date}T${start_time}`, tz);
          let end = end_time ? zonedWallTimeToUtc(`${end_date ?? date}T${end_time}`, tz) : new Date(start.getTime() + 3_600_000);
          if (end <= start) end = new Date(end.getTime() + 86_400_000);
          starts_at = start.toISOString();
          ends_at = end.toISOString();
        }
        const row = check(
          await sb
            .from("events")
            .insert({
              title: title.trim(),
              starts_at,
              ends_at,
              all_day: allDay,
              location: location ?? "",
              description: notes ?? "",
              recurrence: repeat ?? "none",
              recurrence_until: repeat && repeat !== "none" ? (repeat_until ?? null) : null,
            })
            .select("id,title")
            .single(),
        ) as { id: string; title: string };
        return {
          created: true,
          id: row.id,
          title: row.title,
          when: allDay ? `${date} (all day)` : `${local(starts_at)} to ${local(ends_at).slice(11)}`,
          repeats: repeat && repeat !== "none" ? repeat : undefined,
          link: `/calendar?date=${date}&event=${row.id}`,
        };
      },
    }),

    list_habits: tool({
      description: "The user's habits with today's status and current and best streaks.",
      inputSchema: z.object({}),
      execute: async () => ({ habits: await habitsWithStatus() }),
    }),

    log_habit: tool({
      description: "Log a habit for a day (default today). By default marks it fully done. Use add to add to the count (for example 2 more glasses of water).",
      inputSchema: z.object({
        habit: z.string().min(1).describe("Habit id or name"),
        date: dateKey.optional(),
        add: z.number().int().min(-99).max(99).optional(),
        undo: z.boolean().optional().describe("Remove the log for that day"),
      }),
      execute: async ({ habit, date, add, undo }) => {
        const day = date ?? today;
        if (day > today) throw new Error("Habits can only be logged for today or past days.");
        const isId = /^[0-9a-f-]{36}$/i.test(habit);
        const found = check(
          isId ? await sb.from("habits").select("*").eq("id", habit) : await sb.from("habits").select("*").ilike("name", `%${escapeLike(habit)}%`).is("archived_at", null),
        ) as Habit[];
        if (found.length === 0) throw new Error(`No habit matches "${habit}".`);
        if (found.length > 1 && !isId) return { ambiguous: true, matches: found.map((h) => ({ id: h.id, name: h.name })) };
        const h = found[0];
        if (undo) {
          check(await sb.from("habit_logs").delete().eq("habit_id", h.id).eq("log_date", day).select("habit_id"));
          return { habit: h.name, date: day, count: 0, done: false };
        }
        const existing = check(await sb.from("habit_logs").select("count").eq("habit_id", h.id).eq("log_date", day).maybeSingle()) as { count: number } | null;
        const count = Math.max(0, Math.min(999, add !== undefined ? (existing?.count ?? 0) + add : h.target_per_day));
        if (count === 0) check(await sb.from("habit_logs").delete().eq("habit_id", h.id).eq("log_date", day).select("habit_id"));
        else check(await sb.from("habit_logs").upsert({ habit_id: h.id, log_date: day, count }, { onConflict: "habit_id,log_date" }).select("habit_id"));
        return { habit: h.name, date: day, count, target: h.target_per_day, done: count >= h.target_per_day };
      },
    }),

    search: tool({
      description: "Search everything the user has (tasks, notes, events, habits, goals, transactions, study items) by text.",
      inputSchema: z.object({ query: z.string().min(1).max(100) }),
      execute: async ({ query }) => {
        const rows = check(await sb.rpc("search_everything", { q: query, per_kind: 5 })) as Database["public"]["Functions"]["search_everything"]["Returns"];
        return { results: rows.map((r) => ({ kind: r.kind, id: r.id, title: r.title, snippet: r.snippet ?? undefined, date: r.ref_date ?? (r.ref_time ? local(r.ref_time) : undefined) })) };
      },
    }),

    read_note: tool({
      description: "Read the text of a note by id (find ids with search).",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const n = check(await sb.from("notes").select("id,title,content_text,tags,updated_at").eq("id", id).maybeSingle()) as {
          id: string;
          title: string;
          content_text: string;
          tags: string[];
          updated_at: string;
        } | null;
        if (!n) throw new Error("No note with that id.");
        return { id: n.id, title: n.title || "Untitled note", tags: n.tags, updated: local(n.updated_at), text: n.content_text.slice(0, 8000), truncated: n.content_text.length > 8000 };
      },
    }),

    create_note: tool({
      description: "Create a note. content may use simple markdown: # headings, - bullet lists, 1. numbered lists, - [ ] checklists.",
      inputSchema: z.object({ title: z.string().max(200), content: z.string().max(50000), tags: z.array(z.string().max(30)).max(10).optional() }),
      execute: async ({ title, content, tags }) => {
        const row = check(
          await sb
            .from("notes")
            .insert({ title: title.trim(), content: markdownToHtml(content), content_text: content.slice(0, 200000), tags: (tags ?? []).map((t) => t.toLowerCase().replace(/\s+/g, "-")) })
            .select("id,title")
            .single(),
        ) as { id: string; title: string };
        return { created: true, id: row.id, title: row.title, link: `/notes/${row.id}` };
      },
    }),

    log_transaction: tool({
      description: `Log an expense or income in the user's currency (${settings.currency}). category is matched by name against the user's categories.`,
      inputSchema: z.object({
        kind: z.enum(["expense", "income"]),
        amount: z.number().positive().max(1e9),
        category: z.string().max(40).optional(),
        description: z.string().max(200).optional(),
        date: dateKey.optional(),
      }),
      execute: async ({ kind, amount, category, description, date }) => {
        const cats = check(await sb.from("expense_categories").select("id,name").eq("kind", kind)) as { id: string; name: string }[];
        const cat = category ? cats.find((c) => c.name.toLowerCase() === category.toLowerCase()) ?? cats.find((c) => c.name.toLowerCase().includes(category.toLowerCase())) : undefined;
        const row = check(
          await sb
            .from("transactions")
            .insert({ kind, amount: Math.round(amount * 100) / 100, category_id: cat?.id ?? null, description: description ?? "", occurred_on: date ?? today })
            .select("id,occurred_on")
            .single(),
        ) as { id: string; occurred_on: string };
        return {
          logged: true,
          id: row.id,
          amount: money(amount),
          kind,
          category: cat?.name ?? "Uncategorized",
          note: category && !cat ? `No category matched "${category}". Available: ${cats.map((c) => c.name).join(", ")}.` : undefined,
          date: row.occurred_on,
        };
      },
    }),

    spending_summary: tool({
      description: "Spending and income for a month (default this month), by category, with budgets.",
      inputSchema: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
      execute: async ({ month }) => {
        const m = month ?? today.slice(0, 7);
        const start = `${m}-01`;
        const [y, mo] = m.split("-").map(Number);
        const next = `${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}-01`;
        const txs = check(await sb.from("transactions").select("amount,kind,category_id,description,occurred_on").gte("occurred_on", start).lt("occurred_on", next).limit(5000)) as {
          amount: number;
          kind: string;
          category_id: string | null;
          description: string;
          occurred_on: string;
        }[];
        const cats = check(await sb.from("expense_categories").select("id,name,monthly_budget")) as { id: string; name: string; monthly_budget: number | null }[];
        const byCat = new Map<string, number>();
        let spent = 0;
        let income = 0;
        for (const t of txs) {
          const a = Number(t.amount);
          if (t.kind === "income") income += a;
          else {
            spent += a;
            byCat.set(t.category_id ?? "none", (byCat.get(t.category_id ?? "none") ?? 0) + a);
          }
        }
        const r = (n: number) => Math.round(n * 100) / 100;
        return {
          month: m,
          spent: money(r(spent)),
          income: money(r(income)),
          balance: money(r(income - spent)),
          monthly_budget: settings.monthly_budget ? money(settings.monthly_budget) : null,
          by_category: [...byCat.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([id, v]) => {
              const c = cats.find((x) => x.id === id);
              return { category: c?.name ?? "Uncategorized", spent: money(r(v)), budget: c?.monthly_budget ? money(c.monthly_budget) : undefined, over_budget: c?.monthly_budget ? v > c.monthly_budget : undefined };
            }),
          largest_expenses: txs
            .filter((t) => t.kind === "expense")
            .sort((a, b) => b.amount - a.amount)
            .slice(0, 5)
            .map((t) => ({ amount: money(Number(t.amount)), description: t.description || undefined, date: t.occurred_on })),
        };
      },
    }),

    list_goals: tool({
      description: "The user's active goals with progress, milestones and deadlines.",
      inputSchema: z.object({ include_completed: z.boolean().optional() }),
      execute: async ({ include_completed }) => {
        let q = sb.from("goals").select("*").neq("status", "archived");
        if (!include_completed) q = q.eq("status", "active");
        const goals = check(await q) as Goal[];
        const milestones = check(await sb.from("goal_milestones").select("*").order("position")) as GoalMilestone[];
        return {
          goals: goals.map((g) => {
            const ms = milestones.filter((m) => m.goal_id === g.id);
            return {
              id: g.id,
              title: g.title,
              status: g.status,
              progress_percent: Math.round(goalProgress(g, ms) * 100),
              type: g.progress_type,
              value: g.progress_type === "numeric" ? `${formatGoalValue(g.current_value, "")} of ${formatGoalValue(g.target_value ?? 0, g.unit)}` : undefined,
              milestones: g.progress_type === "milestones" ? ms.map((m) => ({ id: m.id, title: m.title, done: Boolean(m.completed_at) })) : undefined,
              target_date: g.target_date,
              link: `/goals/${g.id}`,
            };
          }),
        };
      },
    }),

    update_goal_progress: tool({
      description: "Add progress to a numeric goal (positive or negative amount), or tick off a milestone of a milestone goal.",
      inputSchema: z.object({
        goal_id: z.string().uuid(),
        amount: z.number().optional().describe("For numeric goals: how much to add"),
        milestone: z.string().optional().describe("For milestone goals: milestone id or title to mark done"),
        note: z.string().max(300).optional(),
      }),
      execute: async ({ goal_id, amount, milestone, note }) => {
        const goal = check(await sb.from("goals").select("*").eq("id", goal_id).maybeSingle()) as Goal | null;
        if (!goal) throw new Error("No goal with that id.");
        if (goal.progress_type === "numeric") {
          if (!amount) throw new Error("Give an amount other than 0 for a numeric goal.");
          check(await sb.from("goal_entries").insert({ goal_id, delta: Math.round(amount * 100) / 100, note: note ?? "" }).select("id"));
          const updated = check(await sb.from("goals").select("*").eq("id", goal_id).single()) as Goal;
          return { goal: goal.title, value: formatGoalValue(updated.current_value, goal.unit), target: formatGoalValue(updated.target_value ?? 0, goal.unit), progress_percent: Math.round(goalProgress(updated) * 100) };
        }
        if (!milestone) throw new Error("Name the milestone to mark done.");
        const ms = check(await sb.from("goal_milestones").select("*").eq("goal_id", goal_id)) as GoalMilestone[];
        const hit = ms.find((m) => m.id === milestone) ?? ms.find((m) => m.title.toLowerCase().includes(milestone.toLowerCase()));
        if (!hit) throw new Error(`No milestone matches "${milestone}". Milestones: ${ms.map((m) => m.title).join("; ")}`);
        check(await sb.from("goal_milestones").update({ completed_at: new Date().toISOString() }).eq("id", hit.id).select("id"));
        const done = ms.filter((m) => m.completed_at || m.id === hit.id).length;
        return { goal: goal.title, milestone_done: hit.title, progress: `${done} of ${ms.length} milestones` };
      },
    }),

    list_study: tool({
      description: "The user's subjects, open homework, tests and exams due in the next days (and overdue ones), and planned study sessions.",
      inputSchema: z.object({ days_ahead: z.number().int().min(1).max(60).optional() }),
      execute: async ({ days_ahead = 14 }) => {
        const until = addDaysToKey(today, days_ahead);
        const subjects = check(await sb.from("subjects").select("id,name,weekly_goal_minutes").is("archived_at", null)) as { id: string; name: string; weekly_goal_minutes: number }[];
        const names = new Map(subjects.map((s) => [s.id, s.name]));
        const items = check(await sb.from("study_items").select("id,title,kind,due_date,due_time,status,subject_id,grade").neq("status", "done").lte("due_date", until).order("due_date").limit(50)) as {
          id: string;
          title: string;
          kind: string;
          due_date: string;
          due_time: string | null;
          status: string;
          subject_id: string | null;
        }[];
        const sessions = check(
          await sb.from("study_sessions").select("id,title,subject_id,starts_at,duration_minutes,completed_at").gte("starts_at", dayStartUtc(today).toISOString()).lt("starts_at", dayStartUtc(until).toISOString()).order("starts_at"),
        ) as { id: string; title: string; subject_id: string | null; starts_at: string; duration_minutes: number; completed_at: string | null }[];
        return {
          subjects: subjects.map((s) => ({ id: s.id, name: s.name, weekly_goal_hours: Math.round(s.weekly_goal_minutes / 6) / 10 })),
          deadlines: items.map((i) => ({ id: i.id, title: i.title, kind: i.kind, subject: i.subject_id ? names.get(i.subject_id) : undefined, due: i.due_date, time: i.due_time?.slice(0, 5), overdue: i.due_date < today })),
          planned_sessions: sessions.map((s) => ({ id: s.id, subject: s.subject_id ? names.get(s.subject_id) : undefined, title: s.title || undefined, start: local(s.starts_at), minutes: s.duration_minutes, done: Boolean(s.completed_at) })),
        };
      },
    }),

    create_study_item: tool({
      description: "Add homework, an assignment, exam, quiz, project or reading with a due date. The subject is created if it does not exist.",
      inputSchema: z.object({
        title: z.string().min(1).max(200),
        kind: z.enum(["homework", "assignment", "exam", "quiz", "project", "reading"]),
        subject: z.string().max(60).optional(),
        due_date: dateKey.optional(),
        due_time: timeHM.optional(),
        notes: z.string().max(5000).optional(),
      }),
      execute: async ({ title, kind, subject, due_date, due_time, notes }) => {
        const s = subject ? await findOrCreateSubject(subject) : null;
        const row = check(
          await sb
            .from("study_items")
            .insert({ title: title.trim(), kind, subject_id: s?.id ?? null, due_date: due_date ?? null, due_time: due_date && due_time ? due_time : null, notes: notes ?? "" })
            .select("id")
            .single(),
        ) as { id: string };
        return { created: true, id: row.id, title, kind, subject: s?.name, due: due_date, link: `/study?item=${row.id}` };
      },
    }),

    plan_study_session: tool({
      description: "Put a study session in the user's week plan. Use it to build study plans before exams (several calls are fine).",
      inputSchema: z.object({
        subject: z.string().max(60).optional(),
        title: z.string().max(200).optional().describe("What to study, like 'Chapter 4 practice problems'"),
        date: dateKey,
        start_time: timeHM,
        minutes: z.number().int().min(5).max(720),
      }),
      execute: async ({ subject, title, date, start_time, minutes }) => {
        const s = subject ? await findOrCreateSubject(subject) : null;
        const start = zonedWallTimeToUtc(`${date}T${start_time}`, tz);
        const row = check(
          await sb.from("study_sessions").insert({ subject_id: s?.id ?? null, title: title ?? "", starts_at: start.toISOString(), duration_minutes: minutes }).select("id").single(),
        ) as { id: string };
        return { planned: true, id: row.id, subject: s?.name, when: local(start.toISOString()), minutes };
      },
    }),

    focus_stats: tool({
      description: "Focus (pomodoro) time over the last days, per day and per subject.",
      inputSchema: z.object({ days: z.number().int().min(1).max(90).optional() }),
      execute: async ({ days = 7 }) => {
        const from = dayStartUtc(addDaysToKey(today, -(days - 1)));
        const rows = check(await sb.from("focus_sessions").select("started_at,duration_seconds,subject_id").gte("started_at", from.toISOString()).limit(5000)) as {
          started_at: string;
          duration_seconds: number;
          subject_id: string | null;
        }[];
        const subjects = check(await sb.from("subjects").select("id,name")) as { id: string; name: string }[];
        const perDay = new Map<string, number>();
        const perSubject = new Map<string, number>();
        for (const r of rows) {
          const day = local(r.started_at).slice(0, 10);
          perDay.set(day, (perDay.get(day) ?? 0) + r.duration_seconds);
          const s = r.subject_id ? (subjects.find((x) => x.id === r.subject_id)?.name ?? "Other") : "No subject";
          perSubject.set(s, (perSubject.get(s) ?? 0) + r.duration_seconds);
        }
        const mins = (s: number) => Math.round(s / 60);
        return {
          total_minutes: mins(rows.reduce((n, r) => n + r.duration_seconds, 0)),
          sessions: rows.length,
          per_day: [...perDay.entries()].sort().map(([day, s]) => ({ day, minutes: mins(s) })),
          per_subject: [...perSubject.entries()].map(([subject, s]) => ({ subject, minutes: mins(s) })),
          daily_goal_minutes: settings.daily_focus_goal_minutes,
        };
      },
    }),
  };
}

export type LifeOsTools = ReturnType<typeof buildTools>;
