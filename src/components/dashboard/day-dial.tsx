"use client";

import { motion } from "motion/react";
import { useState } from "react";
import type { CalItem } from "@/components/calendar/calendar-items";
import { timeLabel } from "@/lib/dates";
import { cn } from "@/lib/utils";

const SIZE = 300;
const C = SIZE / 2;
const R_OUTER = 128;
const R_FOCUS = 104;
const STROKE = 18;
// Room around the dial for the hour labels, which sit outside the ring.
const PAD = 26;
const LABEL_HOURS = [0, 6, 12, 18];

/** "00" or "12 AM": the same clock style as the time shown in the middle of the dial. */
function hourLabel(h: number) {
  return new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" }).replace(/\s+/g, " ");
}
// The "now" hand runs from just inside the focus ring to the outer edge, so it never
// crosses the time and the "next up" text in the middle.
const HAND_IN = R_FOCUS - 14;
const HAND_OUT = R_OUTER + STROKE / 2 + 1;

function angle(minutes: number) {
  return (minutes / 1440) * Math.PI * 2 - Math.PI / 2;
}

function point(r: number, minutes: number) {
  const a = angle(minutes);
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
}

function arc(r: number, from: number, to: number) {
  const span = Math.max(to - from, 4);
  const [x0, y0] = point(r, from);
  const [x1, y1] = point(r, from + span);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${span > 720 ? 1 : 0} 1 ${x1} ${y1}`;
}

export type DialFocus = { start: Date; end: Date };

/**
 * Today on a 24-hour dial: events and study sessions as arcs on the outer ring,
 * logged focus time on the inner ring, and a hand for the current time.
 */
export function DayDial({ items, focus, now, dayStart, onOpen }: { items: CalItem[]; focus: DialFocus[]; now: Date; dayStart: Date; onOpen: (item: CalItem) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const dayStartMs = dayStart.getTime();
  const toMin = (d: Date) => Math.min(1440, Math.max(0, (d.getTime() - dayStartMs) / 60000));
  const nowMin = toMin(now);
  const timed = items.filter((i) => !i.allDay);
  const [hx0, hy0] = point(HAND_IN, nowMin);
  const [hx, hy] = point(HAND_OUT, nowMin);
  const next = timed.find((i) => i.start.getTime() > now.getTime());
  const current = timed.find((i) => i.start.getTime() <= now.getTime() && i.end.getTime() > now.getTime());
  const hovered = hover ? timed.find((i) => i.key === hover) : null;
  const focusMinutes = Math.round(focus.reduce((n, f) => n + (f.end.getTime() - f.start.getTime()) / 60000, 0));

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px]">
      <svg viewBox={`${-PAD} ${-PAD} ${SIZE + PAD * 2} ${SIZE + PAD * 2}`} className="size-full" role="img" aria-label={`Day dial: ${timed.length} scheduled items, ${focusMinutes} minutes of focus so far`}>
        {/* The part of the day that has passed */}
        <path d={`M ${C} ${C} L ${point(R_FOCUS - 10, 0).join(" ")} A ${R_FOCUS - 10} ${R_FOCUS - 10} 0 ${nowMin > 720 ? 1 : 0} 1 ${point(R_FOCUS - 10, nowMin).join(" ")} Z`} fill="var(--surface-2)" />
        <circle cx={C} cy={C} r={R_OUTER} fill="none" stroke="var(--surface-3)" strokeWidth={STROKE} />
        <circle cx={C} cy={C} r={R_FOCUS} fill="none" stroke="var(--surface-2)" strokeWidth={6} />
        {Array.from({ length: 24 }, (_, h) => {
          const major = h % 6 === 0;
          const [x0, y0] = point(R_OUTER + STROKE / 2 + 3, h * 60);
          const [x1, y1] = point(R_OUTER + STROKE / 2 + (major ? 10 : 6), h * 60);
          return <line key={h} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--ink-3)" strokeOpacity={major ? 0.9 : 0.35} strokeWidth={major ? 1.5 : 1} />;
        })}
        {/* Hour labels make clear this is a 24-hour dial: midnight at the top, noon at the bottom. */}
        {LABEL_HOURS.map((h) => {
          const [x, y] = point(R_OUTER + STROKE / 2 + 20, h * 60);
          return (
            <text key={h} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="11" fill="var(--ink-3)">
              {hourLabel(h)}
            </text>
          );
        })}
        {focus.map((f, i) => (
          <motion.path
            key={`f${i}`}
            d={arc(R_FOCUS, toMin(f.start), toMin(f.end))}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={6}
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.6, delay: 0.5 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
        {timed.map((item, i) => (
          <motion.path
            key={item.key}
            d={arc(R_OUTER, toMin(item.start), toMin(item.end))}
            fill="none"
            stroke={`var(--c-${item.color})`}
            strokeWidth={STROKE}
            strokeOpacity={item.done ? 0.45 : hover && hover !== item.key ? 0.55 : 1}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, delay: 0.1 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="cursor-pointer"
            onMouseEnter={() => setHover(item.key)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onOpen(item)}
          />
        ))}
        <line x1={hx0} y1={hy0} x2={hx} y2={hy} stroke="var(--surface)" strokeWidth={6} strokeLinecap="round" />
        <line x1={hx0} y1={hy0} x2={hx} y2={hy} stroke="var(--ink)" strokeWidth={2.5} strokeLinecap="round" />
        <circle cx={hx0} cy={hy0} r={4} fill="var(--danger)" stroke="var(--surface)" strokeWidth={2} />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-[76px] text-center">
        {hovered ? (
          <>
            <span className="line-clamp-2 text-sm font-semibold">{hovered.title}</span>
            <span className="mt-0.5 text-[12px] tabular text-ink-3">
              {timeLabel(hovered.start)} to {timeLabel(hovered.end)}
            </span>
          </>
        ) : (
          <>
            <span className="font-display text-[34px] font-semibold leading-none tracking-[-0.02em] tabular">{timeLabel(now)}</span>
            <span className={cn("mt-2 line-clamp-2 text-[12px]", current ? "font-medium text-ink" : "text-ink-3")}>
              {current ? `Now: ${current.title}` : next ? `Next: ${next.title} at ${timeLabel(next.start)}` : timed.length ? "Nothing else scheduled" : "No events today"}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
