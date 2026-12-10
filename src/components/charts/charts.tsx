"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Small, dependency-free SVG charts. Rules followed (see docs/ARCHITECTURE.md):
 * one series = one color, thin marks with rounded data-ends, 2px gaps between bars,
 * hairline recessive grid, labels in text colors, a hover tooltip on every mark,
 * and a hidden table so the numbers are available without seeing the chart.
 */

export type BarDatum = { key: string; label: string; value: number; tooltip?: ReactNode; highlight?: boolean };

function niceMax(value: number) {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  const n = value / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * pow;
}

/** Vertical bars over time. `reference` draws a labelled goal line. */
export function BarChart({
  data,
  height = 160,
  formatValue,
  reference,
  title,
  color = "var(--accent)",
  emptyLabel = "No data yet",
  labelEvery = 1,
}: {
  data: BarDatum[];
  height?: number;
  formatValue: (v: number) => string;
  reference?: { value: number; label: string };
  title: string;
  color?: string;
  emptyLabel?: string;
  labelEvery?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), reference?.value ?? 0));
  const allZero = data.every((d) => d.value === 0);
  const plotH = height - 22;
  const n = data.length || 1;

  return (
    <figure className="relative" aria-label={title}>
      <div ref={wrap} className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        {/* Gridlines: baseline and the top of the scale */}
        <div className="absolute inset-x-0 top-0 border-t border-line/70" aria-hidden />
        <div className="absolute inset-x-0 border-t border-line" style={{ top: plotH }} aria-hidden />
        <span className="absolute right-0 top-1 text-[10px] tabular text-ink-3" aria-hidden>
          {formatValue(max)}
        </span>
        {reference && reference.value > 0 ? (
          <div className="absolute inset-x-0 flex items-center gap-1" style={{ top: plotH - (reference.value / max) * plotH }} aria-hidden>
            <span className="h-px flex-1 bg-ink-3/60" />
            <span className="-translate-y-2 rounded bg-surface px-1 text-[10px] font-medium text-ink-2">{reference.label}</span>
          </div>
        ) : null}
        <div className="absolute inset-x-0 top-0 flex items-end gap-[2px]" style={{ height: plotH }}>
          {data.map((d, i) => {
            const h = allZero ? 0 : Math.max((d.value / max) * plotH, d.value > 0 ? 3 : 0);
            return (
              <div
                key={d.key}
                className="relative flex h-full flex-1 items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={`${d.label}: ${formatValue(d.value)}`}
              >
                <div
                  className="w-full max-w-[28px] rounded-t-[4px] transition-[height,opacity] duration-500 ease-[var(--ease-out-quint)]"
                  style={{
                    height: h,
                    background: color,
                    opacity: hover === null || hover === i ? (d.highlight === false ? 0.45 : 1) : 0.45,
                  }}
                />
              </div>
            );
          })}
        </div>
        {/* Each label is centered on its bar and may be wider than it, so it never gets cut. */}
        <div className="absolute inset-x-0 bottom-0 flex h-4 gap-[2px]" aria-hidden>
          {data.map((d, i) => (
            <span key={d.key} className="relative flex-1">
              {i % labelEvery === 0 ? (
                <span className="absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap text-[10px] text-ink-3">{d.label}</span>
              ) : null}
            </span>
          ))}
        </div>
        {hover !== null && data[hover] ? (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-[8px] bg-ink px-2 py-1 text-[12px] text-bg shadow-pop"
            style={{
              left: `${((hover + 0.5) / n) * 100}%`,
              top: Math.max(0, plotH - (data[hover].value / max) * plotH - 6),
            }}
          >
            {data[hover].tooltip ?? (
              <>
                <span className="font-semibold">{formatValue(data[hover].value)}</span> <span className="opacity-70">{data[hover].label}</span>
              </>
            )}
          </div>
        ) : null}
        {allZero ? (
          <div className="absolute inset-x-0 top-0 flex items-center justify-center text-[13px] text-ink-3" style={{ height: plotH }}>
            {emptyLabel}
          </div>
        ) : null}
      </div>
      <DataTable caption={title} rows={data.map((d) => [d.label, formatValue(d.value)])} />
    </figure>
  );
}

export type RankedDatum = { key: string; label: ReactNode; text: string; value: number; limit?: number | null; icon?: ReactNode; detail?: ReactNode };

/** Ranked horizontal bars with labels on every row; an optional limit draws a budget tick. */
export function RankedBars({
  data,
  formatValue,
  title,
  color = "var(--accent)",
}: {
  data: RankedDatum[];
  formatValue: (v: number) => string;
  title: string;
  color?: string;
}) {
  const max = Math.max(...data.map((d) => Math.max(d.value, d.limit ?? 0)), 1);
  return (
    <figure aria-label={title}>
      <ul className="space-y-3">
        {data.map((d) => {
          const over = d.limit !== undefined && d.limit !== null && d.value > d.limit;
          return (
            <li key={d.key} title={`${d.text}: ${formatValue(d.value)}${d.limit ? ` of ${formatValue(d.limit)}` : ""}`}>
              <div className="mb-1.5 flex items-center gap-2 text-sm">
                {d.icon}
                <span className="min-w-0 flex-1 truncate">{d.label}</span>
                <span className="shrink-0 font-medium tabular">{formatValue(d.value)}</span>
                {d.limit ? <span className="shrink-0 text-[12px] tabular text-ink-3">of {formatValue(d.limit)}</span> : null}
              </div>
              <div className="relative h-2 rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-quint)]"
                  style={{ width: `${(Math.min(d.value, max) / max) * 100}%`, background: over ? "var(--danger)" : color }}
                />
                {d.limit ? <span className="absolute -top-1 h-4 w-[2px] rounded-full bg-ink" style={{ left: `calc(${(d.limit / max) * 100}% - 1px)` }} aria-hidden /> : null}
              </div>
              {d.detail ? <div className="mt-1 text-[12px] text-ink-3">{d.detail}</div> : null}
            </li>
          );
        })}
      </ul>
      <DataTable caption={title} rows={data.map((d) => [d.text, formatValue(d.value), d.limit ? formatValue(d.limit) : ""])} />
    </figure>
  );
}

export type LinePoint = { x: number; y: number; label: string };

/** A single line over time with an optional target line. x is a timestamp. */
export function LineChart({
  points,
  height = 180,
  formatValue,
  target,
  title,
}: {
  points: LinePoint[];
  height?: number;
  formatValue: (v: number) => string;
  target?: { value: number; label: string };
  title: string;
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = height;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  if (points.length === 0) {
    return <div className="flex items-center justify-center text-[13px] text-ink-3" style={{ height }}>No progress logged yet</div>;
  }
  const ys = points.map((p) => p.y).concat(target ? [target.value] : []);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  const span = maxY - minY;
  minY -= span * 0.08;
  maxY += span * 0.08;
  const minX = points[0].x;
  const maxX = points.length > 1 ? points[points.length - 1].x : minX + 1;
  const sx = (x: number) => pad.l + ((x - minX) / (maxX - minX || 1)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + (1 - (y - minY) / (maxY - minY)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];

  return (
    <figure aria-label={title} className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        style={{ height }}
        preserveAspectRatio="none"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * W;
          let best = 0;
          for (let i = 1; i < points.length; i++) if (Math.abs(sx(points[i].x) - x) < Math.abs(sx(points[best].x) - x)) best = i;
          setHover(best);
        }}
        aria-hidden
      >
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.16" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
        {target ? (
          <line x1={pad.l} x2={W - pad.r} y1={sy(target.value)} y2={sy(target.value)} stroke="var(--ink-3)" strokeOpacity="0.7" vectorEffect="non-scaling-stroke" />
        ) : null}
        <path d={`${path} L${sx(last.x)},${H - pad.b} L${sx(points[0].x)},${H - pad.b} Z`} fill={`url(#fill-${id})`} />
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover !== null ? (
          <line x1={sx(points[hover].x)} x2={sx(points[hover].x)} y1={pad.t} y2={H - pad.b} stroke="var(--ink-3)" strokeOpacity="0.5" vectorEffect="non-scaling-stroke" />
        ) : null}
      </svg>
      {/* Markers in HTML so they stay round when the SVG stretches */}
      {points.map((p, i) =>
        i === hover || i === points.length - 1 ? (
          <span
            key={i}
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent"
            style={{ left: `${(sx(p.x) / W) * 100}%`, top: sy(p.y) }}
          />
        ) : null,
      )}
      {target ? (
        <span className="pointer-events-none absolute right-1 -translate-y-full rounded bg-surface px-1 text-[10px] font-medium text-ink-2" style={{ top: sy(target.value) }}>
          {target.label}
        </span>
      ) : null}
      {hover !== null ? (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] whitespace-nowrap rounded-[8px] bg-ink px-2 py-1 text-[12px] text-bg shadow-pop"
          style={{ left: `${(sx(points[hover].x) / W) * 100}%`, top: sy(points[hover].y) }}
        >
          <span className="font-semibold">{formatValue(points[hover].y)}</span> <span className="opacity-70">{points[hover].label}</span>
        </div>
      ) : null}
      <div className="flex justify-between text-[10px] text-ink-3" aria-hidden>
        <span>{points[0].label}</span>
        {points.length > 1 && last.label !== points[0].label ? <span>{last.label}</span> : null}
      </div>
      <DataTable caption={title} rows={points.map((p) => [p.label, formatValue(p.y)])} />
    </figure>
  );
}

/** Screen-reader table with the chart's numbers. */
function DataTable({ caption, rows }: { caption: string; rows: string[][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A big number with a small label, for figures that need no chart. */
export function StatTile({ label, value, detail, className }: { label: string; value: ReactNode; detail?: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-[14px] bg-surface-2/70 p-3.5", className)}>
      <p className="text-[12px] font-medium text-ink-3">{label}</p>
      <p className="mt-1 font-display text-[24px] font-semibold leading-none tracking-[-0.01em] tabular">{value}</p>
      {detail ? <p className="mt-1.5 text-[12px] text-ink-3">{detail}</p> : null}
    </div>
  );
}
