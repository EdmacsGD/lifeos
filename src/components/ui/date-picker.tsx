"use client";

import { CalendarDays, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { addDaysToKey, describeDue, fromDateKey, startOfWeek, toDateKey, type DateKey, LOCALE } from "@/lib/dates";
import { addDays } from "date-fns";
import { useToday } from "@/lib/hooks/use-today";
import { useSettings } from "@/components/app/session";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./menu";
import { MonthGrid } from "./month-grid";

const toneClass = {
  overdue: "text-danger",
  today: "text-success",
  soon: "text-accent",
  later: "text-ink-2",
  none: "text-ink-3",
} as const;

export function DatePicker({
  value,
  onChange,
  placeholder = "Add date",
  allowClear = true,
  className,
  trigger,
  id,
}: {
  value: DateKey | null;
  onChange: (value: DateKey | null) => void;
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
  trigger?: ReactNode;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const today = useToday();
  const { week_starts_on } = useSettings();
  const due = describeDue(value, today);
  const nextWeek = toDateKey(addDays(startOfWeek(fromDateKey(today), week_starts_on), 7));

  const pick = (key: DateKey | null) => {
    onChange(key);
    setOpen(false);
  };

  const quick: { label: string; key: DateKey }[] = [
    { label: "Today", key: today },
    { label: "Tomorrow", key: addDaysToKey(today, 1) },
    { label: "Next week", key: nextWeek },
  ];

  const clearable = Boolean(value && allowClear && !trigger);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The clear button is a sibling of the trigger, never inside it. */}
      <div className="relative w-full">
        <PopoverTrigger asChild>
          {trigger ?? (
            <button
              id={id}
              type="button"
              className={cn(
                "inline-flex h-10 w-full items-center gap-2 rounded-control border border-line bg-surface-2/60 px-3 text-left text-[15px] transition-colors hover:border-line-strong sm:text-sm",
                clearable && "pr-10",
                className,
              )}
            >
              <CalendarDays className="size-4 text-ink-3" />
              <span className={cn("flex-1 truncate", value ? toneClass[due.tone] : "text-ink-3")}>
                {value ? `${due.label}${due.tone === "later" || due.tone === "overdue" ? "" : ` (${fromDateKey(value).toLocaleDateString(LOCALE, { day: "numeric", month: "short" })})`}` : placeholder}
              </span>
            </button>
          )}
        </PopoverTrigger>
        {clearable ? (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onChange(null)}
            className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 outline-none hover:bg-surface-3 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
      <PopoverContent className="p-3">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => pick(q.key)}
              className={cn(
                "h-8 rounded-full px-3 text-[13px] font-medium transition-colors",
                value === q.key ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink",
              )}
            >
              {q.label}
            </button>
          ))}
          {allowClear && value ? (
            <button
              type="button"
              onClick={() => pick(null)}
              className="h-8 rounded-full px-3 text-[13px] font-medium text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              No date
            </button>
          ) : null}
        </div>
        <MonthGrid value={value} onSelect={pick} today={today} weekStartsOn={week_starts_on} />
      </PopoverContent>
    </Popover>
  );
}
