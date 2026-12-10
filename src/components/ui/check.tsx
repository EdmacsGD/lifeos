"use client";

import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

const PRIORITY_RING: Record<number, string> = {
  0: "var(--ink-3)",
  1: "var(--c-blue)",
  2: "var(--c-amber)",
  3: "var(--c-red)",
};

/** Round completion toggle used for tasks, milestones and study items. */
export function CheckButton({
  checked,
  onToggle,
  priority = 0,
  color,
  size = 20,
  label,
  className,
}: {
  checked: boolean;
  onToggle: () => void;
  priority?: number;
  color?: string;
  size?: number;
  label: string;
  className?: string;
}) {
  const ring = color ?? PRIORITY_RING[priority] ?? PRIORITY_RING[0];
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "group relative inline-flex shrink-0 items-center justify-center rounded-full transition-transform active:scale-90",
        className,
      )}
      style={{ width: size + 8, height: size + 8, "--ring": ring } as CSSProperties}
    >
      <motion.span
        initial={false}
        animate={{ scale: checked ? [1, 1.18, 1] : 1 }}
        transition={{ duration: 0.28 }}
        className={cn(
          "flex items-center justify-center rounded-full border-[1.75px] transition-colors duration-150",
          checked ? "border-transparent bg-[var(--ring)]" : "border-[var(--ring)] group-hover:bg-[color-mix(in_oklab,var(--ring)_14%,transparent)]",
        )}
        style={{ width: size, height: size, ...(checked && priority === 0 && !color ? { background: "var(--accent)" } : {}) }}
      >
        <svg viewBox="0 0 16 16" className="size-[70%]" fill="none" aria-hidden>
          <motion.path
            d="M3.5 8.5l3 3 6-7"
            stroke={checked ? "var(--bg)" : "var(--ring)"}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className={cn(!checked && "group-hover:!opacity-60")}
          />
        </svg>
      </motion.span>
    </button>
  );
}
