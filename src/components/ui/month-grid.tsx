"use client";

import { addDays, addMonths, startOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { fromDateKey, monthLabel, startOfWeek, toDateKey, weekdayLabels, type DateKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** Compact month calendar used by the date picker. */
export function MonthGrid({
  value,
  onSelect,
  today,
  weekStartsOn,
}: {
  value: DateKey | null;
  onSelect: (key: DateKey) => void;
  today: DateKey;
  weekStartsOn: 0 | 1;
}) {
  const [month, setMonth] = useState(() => startOfMonth(fromDateKey(value ?? today)));
  const gridStart = startOfWeek(month, weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const labels = weekdayLabels(weekStartsOn, "narrow");

  return (
    <div className="w-[264px] select-none">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-sm font-semibold">{monthLabel(month)}</span>
        <div className="flex">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="inline-flex size-8 items-center justify-center rounded-[8px] text-ink-2 hover:bg-surface-2"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="inline-flex size-8 items-center justify-center rounded-[8px] text-ink-2 hover:bg-surface-2"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-ink-3">
        {labels.map((l, i) => (
          <span key={i} className="py-1">
            {l}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {days.map((d) => {
          const key = toDateKey(d);
          const inMonth = d.getMonth() === month.getMonth();
          const selected = key === value;
          const isToday = key === today;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(key)}
              aria-label={key}
              aria-pressed={selected}
              className={cn(
                "mx-auto inline-flex size-9 items-center justify-center rounded-full text-[13px] tabular transition-colors",
                inMonth ? "text-ink" : "text-ink-3/60",
                selected ? "bg-accent font-semibold text-accent-ink" : "hover:bg-surface-2",
                isToday && !selected && "font-semibold text-accent ring-1 ring-accent/40",
              )}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
