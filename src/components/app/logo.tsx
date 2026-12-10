import { cn } from "@/lib/utils";

/** The mark is a day dial: a ring with the part of the day already done filled in. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <circle cx="16" cy="16" r="9" fill="none" stroke="var(--accent-ink)" strokeOpacity="0.35" strokeWidth="3" />
      <path d="M16 7a9 9 0 0 1 8.56 11.78" fill="none" stroke="var(--accent-ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.4" fill="var(--accent-ink)" />
    </svg>
  );
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {compact ? null : (
        <span className="font-display text-[19px] font-bold tracking-[-0.03em] text-ink">
          life<span className="text-ink-3">os</span>
        </span>
      )}
    </span>
  );
}
