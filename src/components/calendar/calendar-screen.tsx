"use client";

import { addDays, addMonths, addWeeks, startOfMonth } from "date-fns";
import { CalendarDays, CheckSquare, ChevronLeft, ChevronRight, GraduationCap, MapPin, Plus, Repeat, SlidersHorizontal } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSettings } from "@/components/app/session";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Page } from "@/components/ui/page";
import { layoutDay } from "@/lib/calendar-layout";
import type { CalendarEvent, Task } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { fromDateKey, isDateKey, longDate, monthLabel, startOfWeek, timeLabel, toDateKey, weekdayLabels, type DateKey } from "@/lib/dates";
import { useIsDesktop } from "@/lib/hooks/use-media";
import { useNow } from "@/lib/hooks/use-now";
import { useToday } from "@/lib/hooks/use-today";
import { cn, plural } from "@/lib/utils";
import { itemsOnDay, useCalendarItems, type CalItem } from "./calendar-items";
import { EventDialog } from "./event-dialog";

type View = "month" | "week" | "day";
const HOUR = 48;

function useStoredToggle(key: string, initial: boolean) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : raw === "1";
    } catch {
      return initial;
    }
  });
  const set = (v: boolean) => {
    setValue(v);
    try {
      localStorage.setItem(key, v ? "1" : "0");
    } catch {}
  };
  return [value, set] as const;
}

export function CalendarScreen() {
  const today = useToday();
  const { week_starts_on } = useSettings();
  const isDesktop = useIsDesktop();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const dateParam = params.get("date");
  const [cursor, setCursor] = useState<DateKey>(isDateKey(dateParam) ? dateParam : today);
  const [view, setView] = useState<View>(() => (window.matchMedia("(min-width: 1024px)").matches ? "week" : "month"));
  const [showTasks, setShowTasks] = useStoredToggle("lifeos-cal-tasks", true);
  const [showStudy, setShowStudy] = useStoredToggle("lifeos-cal-study", true);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [newEvent, setNewEvent] = useState<{ date: DateKey; start?: string } | null>(null);

  const cursorDate = fromDateKey(cursor);
  const { rangeStart, rangeEnd } = useMemo(() => {
    if (view === "month") {
      const start = startOfWeek(startOfMonth(cursorDate), week_starts_on);
      return { rangeStart: start, rangeEnd: addDays(start, 42) };
    }
    if (view === "week") {
      const start = startOfWeek(cursorDate, week_starts_on);
      return { rangeStart: start, rangeEnd: addDays(start, 7) };
    }
    return { rangeStart: cursorDate, rangeEnd: addDays(cursorDate, 1) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, cursor, week_starts_on]);

  const { items, isError, refetch } = useCalendarItems(rangeStart, rangeEnd, { tasks: showTasks, study: showStudy });

  // Deep link from search: /calendar?date=...&event=id opens that event.
  const eventParam = params.get("event");
  const linkedEvent = eventParam ? (items.find((i) => i.event?.id === eventParam)?.event ?? null) : null;
  const dialogEvent = editingEvent ?? linkedEvent;
  const clearEventParam = () => {
    if (!eventParam) return;
    const sp = new URLSearchParams(params.toString());
    sp.delete("event");
    router.replace(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
  };

  const move = (dir: -1 | 1) => {
    const next = view === "month" ? addMonths(cursorDate, dir) : view === "week" ? addWeeks(cursorDate, dir) : addDays(cursorDate, dir);
    setCursor(toDateKey(next));
  };

  const openItem = (item: CalItem) => {
    if (item.event) setEditingEvent(item.event);
    else if (item.task) setEditingTask(item.task);
    else if (item.studyItem) router.push(`/study?item=${item.studyItem.id}`);
    else if (item.session) router.push(`/study?tab=plan`);
  };

  const title =
    view === "day"
      ? longDate(cursorDate)
      : view === "week"
        ? `${monthLabel(rangeStart)}${rangeStart.getMonth() !== addDays(rangeEnd, -1).getMonth() ? ` / ${monthLabel(addDays(rangeEnd, -1))}` : ""}`
        : monthLabel(cursorDate);

  return (
    <Page wide className="lg:pb-6">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3">
        <h1 className="mr-auto font-display text-[24px] font-semibold tracking-[-0.02em] sm:text-[28px]">{title}</h1>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" aria-label="Previous" onClick={() => move(-1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCursor(today)}>
            Today
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="Next" onClick={() => move(1)}>
            <ChevronRight />
          </Button>
        </div>
        <Segmented
          size="sm"
          aria-label="Calendar view"
          value={view}
          onChange={setView}
          options={[
            { value: "month", label: "Month" },
            { value: "week", label: "Week" },
            { value: "day", label: "Day" },
          ]}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon-sm" aria-label="Show on calendar">
              <SlidersHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>Also show</DropdownMenuLabel>
            <DropdownMenuCheckItem checked={showTasks} onCheckedChange={(v) => setShowTasks(Boolean(v))}>
              <CheckSquare /> Tasks with due dates
            </DropdownMenuCheckItem>
            <DropdownMenuCheckItem checked={showStudy} onCheckedChange={(v) => setShowStudy(Boolean(v))}>
              <GraduationCap /> Study deadlines and sessions
            </DropdownMenuCheckItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" onClick={() => setNewEvent({ date: view === "month" ? cursor : cursor })}>
          <Plus /> Event
        </Button>
      </div>

      {isError ? (
        <ErrorState message="Your calendar could not be loaded." onRetry={() => refetch()} />
      ) : view === "month" ? (
        <MonthView
          items={items}
          gridStart={rangeStart}
          month={cursorDate.getMonth()}
          today={today}
          selected={cursor}
          weekStartsOn={week_starts_on}
          compact={!isDesktop}
          onSelectDay={(key) => setCursor(key)}
          onCreate={(key) => setNewEvent({ date: key })}
          onOpen={openItem}
        />
      ) : (
        <TimeGrid
          days={Array.from({ length: view === "week" ? 7 : 1 }, (_, i) => toDateKey(addDays(rangeStart, i)))}
          items={items}
          today={today}
          onCreate={(date, start) => setNewEvent({ date, start })}
          onOpen={openItem}
          onPickDay={(key) => {
            setCursor(key);
            setView("day");
          }}
        />
      )}

      {view === "month" && !isDesktop ? <DayAgenda day={cursor} items={itemsOnDay(items, cursor)} today={today} onOpen={openItem} onCreate={() => setNewEvent({ date: cursor })} /> : null}

      <EventDialog
        open={Boolean(dialogEvent) || Boolean(newEvent)}
        event={dialogEvent}
        defaults={newEvent ?? undefined}
        onOpenChange={(o) => {
          if (!o) {
            setEditingEvent(null);
            setNewEvent(null);
            clearEventParam();
          }
        }}
      />
      <TaskDialog open={Boolean(editingTask)} task={editingTask} onOpenChange={(o) => !o && setEditingTask(null)} />
    </Page>
  );
}

function Chip({ item, onOpen, showTime = true }: { item: CalItem; onOpen: (i: CalItem) => void; showTime?: boolean }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(item);
      }}
      style={colorStyle(item.color)}
      className={cn(
        "flex w-full items-center gap-1 truncate rounded-[6px] px-1.5 py-[3px] text-left text-[12px] font-medium leading-tight transition-opacity hover:opacity-80",
        item.allDay ? "tint" : "text-ink",
        item.done && "line-through opacity-60",
      )}
    >
      {!item.allDay ? <span className="size-1.5 shrink-0 rounded-full fill-c" /> : null}
      {item.kind === "task" ? <CheckSquare className="size-3 shrink-0" /> : null}
      {!item.allDay && showTime ? <span className="shrink-0 tabular text-ink-3">{timeLabel(item.start)}</span> : null}
      <span className="truncate">{item.title}</span>
    </button>
  );
}

function MonthView({
  items,
  gridStart,
  month,
  today,
  selected,
  weekStartsOn,
  compact,
  onSelectDay,
  onCreate,
  onOpen,
}: {
  items: CalItem[];
  gridStart: Date;
  month: number;
  today: DateKey;
  selected: DateKey;
  weekStartsOn: 0 | 1;
  compact: boolean;
  onSelectDay: (key: DateKey) => void;
  onCreate: (key: DateKey) => void;
  onOpen: (i: CalItem) => void;
}) {
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const labels = weekdayLabels(weekStartsOn, compact ? "narrow" : "short");
  return (
    <div className="overflow-hidden rounded-panel border border-line bg-surface">
      <div className="grid grid-cols-7 border-b border-line">
        {labels.map((l, i) => (
          <div key={i} className="px-2 py-2 text-center text-[12px] font-medium text-ink-3 sm:text-left">
            {l}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const key = toDateKey(d);
          const dayItems = itemsOnDay(items, key);
          const inMonth = d.getMonth() === month;
          const isToday = key === today;
          const isSelected = key === selected;
          const visible = dayItems.slice(0, 3);
          return (
            <div
              key={key}
              className={cn(
                "group relative flex flex-col border-line transition-colors hover:bg-surface-2/50 has-[>button:first-child:focus-visible]:bg-surface-2",
                i % 7 !== 6 && "border-r",
                i < 35 && "border-b",
                compact ? "h-14 items-center pt-1.5" : "min-h-[112px] p-1.5",
                !inMonth && "bg-surface-2/30",
                compact && isSelected && "bg-accent/8",
              )}
            >
              {/* The cell's own action covers it; the day number and items sit above (z-10). */}
              <button
                type="button"
                aria-label={compact ? `${longDate(d)}, ${plural(dayItems.length, "item")}` : `Add an event on ${longDate(d)}`}
                aria-pressed={compact ? isSelected : undefined}
                onClick={() => (compact ? onSelectDay(key) : onCreate(key))}
                className="absolute inset-0 cursor-pointer outline-none"
              />
              {compact ? (
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none relative inline-flex size-7 items-center justify-center rounded-full text-[13px] tabular",
                    !inMonth && "text-ink-3",
                    isToday && "bg-accent font-semibold text-accent-ink",
                    isSelected && !isToday && "ring-1 ring-accent font-semibold text-accent",
                  )}
                >
                  {d.getDate()}
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Open ${longDate(d)} in day view`}
                  onClick={() => onSelectDay(key)}
                  className={cn(
                    "relative z-10 inline-flex size-7 items-center justify-center rounded-full text-[13px] tabular outline-none hover:ring-1 hover:ring-line-strong focus-visible:ring-2 focus-visible:ring-accent/50",
                    !inMonth && "text-ink-3",
                    isToday && "bg-accent font-semibold text-accent-ink",
                  )}
                >
                  {d.getDate()}
                </button>
              )}
              {compact ? (
                <span aria-hidden className="pointer-events-none relative mt-1 flex gap-0.5">
                  {dayItems.slice(0, 4).map((it) => (
                    <span key={it.key} style={colorStyle(it.color)} className="size-1.5 rounded-full fill-c" />
                  ))}
                </span>
              ) : (
                <div className="pointer-events-none relative z-10 mt-1 flex min-w-0 flex-col gap-0.5 [&>button]:pointer-events-auto">
                  {visible.map((it) => (
                    <Chip key={it.key} item={it} onOpen={onOpen} />
                  ))}
                  {dayItems.length > 3 ? (
                    <button
                      type="button"
                      onClick={() => onSelectDay(key)}
                      className="self-start px-1.5 text-left text-[12px] font-medium text-ink-3 hover:text-ink"
                    >
                      {dayItems.length - 3} more
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DayAgenda({ day, items, today, onOpen, onCreate }: { day: DateKey; items: CalItem[]; today: DateKey; onOpen: (i: CalItem) => void; onCreate: () => void }) {
  return (
    <section className="mt-5" aria-label="Selected day">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">{day === today ? "Today" : longDate(fromDateKey(day))}</h2>
        <Button size="sm" variant="ghost" onClick={onCreate}>
          <Plus /> Add
        </Button>
      </div>
      {items.length === 0 ? (
        <EmptyState compact icon={CalendarDays} title="Nothing planned" description="Tap Add to put something on this day." />
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={it.key}>
              <AgendaRow item={it} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AgendaRow({ item, onOpen }: { item: CalItem; onOpen: (i: CalItem) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      style={colorStyle(item.color)}
      className="flex w-full items-stretch gap-3 rounded-[14px] border border-line bg-surface p-3 text-left transition-colors hover:bg-surface-2"
    >
      <span className="w-1 shrink-0 rounded-full fill-c" />
      <span className="w-14 shrink-0 pt-0.5 text-[12px] tabular text-ink-2">
        {item.allDay ? "All day" : (
          <>
            {timeLabel(item.start)}
            <span className="block text-ink-3">{timeLabel(item.end)}</span>
          </>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-medium", item.done && "text-ink-3 line-through")}>{item.title}</span>
        <span className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-3">
          {item.kind === "task" ? "Task" : item.kind === "study-item" ? "Deadline" : item.kind === "study-session" ? "Study session" : "Event"}
          {item.event?.recurrence && item.event.recurrence !== "none" ? <Repeat className="size-3" /> : null}
          {item.location ? (
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <MapPin className="size-3 shrink-0" />
              {item.location}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function TimeGrid({
  days,
  items,
  today,
  onCreate,
  onOpen,
  onPickDay,
}: {
  days: DateKey[];
  items: CalItem[];
  today: DateKey;
  onCreate: (date: DateKey, start: string) => void;
  onOpen: (i: CalItem) => void;
  onPickDay: (key: DateKey) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const now = useNow(60_000);
  useEffect(() => {
    // Start the view at 7:00, where most days begin.
    scroller.current?.scrollTo({ top: HOUR * 7 - 8 });
  }, []);

  const cols = days.length;
  const gridStyle = { gridTemplateColumns: `3.25rem repeat(${cols}, minmax(0, 1fr))` } as CSSProperties;
  const allDayByDay = days.map((d) => itemsOnDay(items, d).filter((i) => i.allDay));
  const hasAllDay = allDayByDay.some((l) => l.length > 0);

  return (
    <div className="overflow-hidden rounded-panel border border-line bg-surface">
      <div className="grid border-b border-line" style={gridStyle}>
        <div />
        {days.map((d) => {
          const date = fromDateKey(d);
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => cols > 1 && onPickDay(d)}
              className={cn("flex flex-col items-center gap-0.5 border-l border-line py-2", cols > 1 && "hover:bg-surface-2/60")}
            >
              <span className="text-[12px] font-medium text-ink-3">{date.toLocaleDateString(undefined, { weekday: "short" })}</span>
              <span className={cn("inline-flex size-8 items-center justify-center rounded-full font-display text-[17px] font-semibold tabular", isToday && "bg-accent text-accent-ink")}>
                {date.getDate()}
              </span>
            </button>
          );
        })}
      </div>
      {hasAllDay ? (
        <div className="grid border-b border-line" style={gridStyle}>
          <div className="px-1 py-1.5 text-right text-[11px] text-ink-3">All day</div>
          {allDayByDay.map((list, i) => (
            <div key={days[i]} className="flex min-w-0 flex-col gap-0.5 border-l border-line p-1">
              {list.map((it) => (
                <Chip key={it.key} item={it} onOpen={onOpen} />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div ref={scroller} className="relative max-h-[calc(100dvh-15rem)] overflow-y-auto lg:max-h-[calc(100dvh-12rem)]">
        <div className="grid" style={{ ...gridStyle, height: HOUR * 24 }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] tabular text-ink-3" style={{ top: HOUR * (h + 1) }}>
                {new Date(2000, 0, 1, h + 1).toLocaleTimeString(undefined, { hour: "numeric" })}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const dayStart = fromDateKey(d);
            const timed = itemsOnDay(items, d).filter((i) => !i.allDay);
            const positioned = layoutDay(timed, dayStart);
            const isToday = d === today;
            const nowMin = now.getHours() * 60 + now.getMinutes();
            return (
              <div
                key={d}
                className="relative border-l border-line"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const minutes = Math.max(0, Math.min(23.5 * 60, Math.floor(((e.clientY - rect.top) / HOUR) * 2) * 30));
                  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
                  const m = String(minutes % 60).padStart(2, "0");
                  onCreate(d, `${h}:${m}`);
                }}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-line/70" style={{ top: HOUR * h }} />
                ))}
                {positioned.map(({ item, top, height, left, width }) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(item);
                    }}
                    style={{
                      ...colorStyle(item.color),
                      top: (top / 60) * HOUR + 1,
                      height: Math.max((height / 60) * HOUR - 2, 18),
                      left: `calc(${left * 100}% + 2px)`,
                      width: `calc(${width * 100}% - 4px)`,
                    }}
                    className={cn(
                      "absolute overflow-hidden rounded-[8px] border-l-[3px] border-[var(--c)] px-1.5 py-1 text-left text-[12px] leading-tight tint transition-[filter] hover:brightness-95",
                      item.done && "opacity-60",
                    )}
                  >
                    <span className={cn("block truncate font-semibold text-ink", item.done && "line-through")}>{item.title}</span>
                    {height >= 40 ? (
                      <span className="block truncate text-ink-2">
                        {timeLabel(item.start)} to {timeLabel(item.end)}
                      </span>
                    ) : null}
                  </button>
                ))}
                {isToday ? (
                  <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (nowMin / 60) * HOUR }}>
                    <span className="-ml-1 size-2 rounded-full bg-danger" />
                    <span className="h-[2px] flex-1 bg-danger" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
