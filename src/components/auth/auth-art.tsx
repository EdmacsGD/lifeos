import Link from "next/link";
import { Logo } from "@/components/app/logo";

const ARCS = [
  { from: 7, to: 8, color: "var(--c-teal)", label: "Run" },
  { from: 8.5, to: 14.5, color: "var(--c-blue)", label: "School" },
  { from: 15, to: 16.5, color: "var(--c-violet)", label: "Focus" },
  { from: 17, to: 18, color: "var(--c-orange)", label: "Practice" },
  { from: 19, to: 20, color: "var(--c-pink)", label: "Study" },
];

function arcPath(cx: number, cy: number, r: number, fromHour: number, toHour: number) {
  const a0 = (fromHour / 24) * Math.PI * 2 - Math.PI / 2;
  const a1 = (toHour / 24) * Math.PI * 2 - Math.PI / 2;
  const large = toHour - fromHour > 12 ? 1 : 0;
  return `M ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A ${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}`;
}

/** A 24-hour day dial: the same idea as the dashboard. */
export function BrandDial({ className }: { className?: string }) {
  return (
        <svg viewBox="0 0 400 400" className={className ?? "size-full"} aria-hidden>
          <circle cx="200" cy="200" r="150" fill="none" stroke="var(--line)" strokeWidth="26" />
          {Array.from({ length: 24 }, (_, h) => {
            const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
            const r1 = h % 6 === 0 ? 108 : 116;
            return (
              <line
                key={h}
                x1={200 + r1 * Math.cos(a)}
                y1={200 + r1 * Math.sin(a)}
                x2={200 + 122 * Math.cos(a)}
                y2={200 + 122 * Math.sin(a)}
                stroke="var(--ink-3)"
                strokeOpacity={h % 6 === 0 ? 0.9 : 0.4}
                strokeWidth={h % 6 === 0 ? 2 : 1}
              />
            );
          })}
          {ARCS.map((a) => (
            <path key={a.label} d={arcPath(200, 200, 150, a.from, a.to)} fill="none" stroke={a.color} strokeWidth="26" strokeLinecap="butt" />
          ))}
          <line x1="200" y1="200" x2={200 + 92 * Math.cos((16 / 24) * Math.PI * 2 - Math.PI / 2)} y2={200 + 92 * Math.sin((16 / 24) * Math.PI * 2 - Math.PI / 2)} stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="200" cy="200" r="6" fill="var(--ink)" />
          {/* Hour labels sit inside the ticks, clear of the colored arcs. */}
          <text x="200" y="108" textAnchor="middle" fontSize="12" fill="var(--ink-3)">00</text>
          <text x="294" y="204" textAnchor="middle" fontSize="12" fill="var(--ink-3)">06</text>
          <text x="200" y="300" textAnchor="middle" fontSize="12" fill="var(--ink-3)">12</text>
          <text x="106" y="204" textAnchor="middle" fontSize="12" fill="var(--ink-3)">18</text>
        </svg>
  );
}

/** Brand panel: a 24-hour day dial, the same idea as the dashboard. */
export function AuthArt() {
  return (
    <aside className="relative hidden overflow-hidden border-r border-line bg-surface lg:flex lg:flex-col lg:justify-between lg:p-12">
      <Link href="/" aria-label="LIFEOS home">
        <Logo />
      </Link>
      <div className="relative mx-auto my-8 aspect-square w-full max-w-[440px]">
        <BrandDial />
      </div>
      <div>
        <p className="max-w-md font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.025em]">
          Your whole day on one dial: plans, habits, study, money and focus.
        </p>
        <ul className="mt-6 flex flex-wrap gap-2 text-[13px] text-ink-2">
          {ARCS.map((a) => (
            <li key={a.label} className="flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1">
              <span className="size-2 rounded-full" style={{ background: a.color }} />
              {a.label}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
