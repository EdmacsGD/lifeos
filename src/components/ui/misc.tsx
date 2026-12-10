"use client";

import { Tooltip as T } from "radix-ui";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { colorStyle } from "@/lib/colors";
import { cn, initials } from "@/lib/utils";

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cn("skeleton rounded-[8px]", className)} style={style} />;
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-line bg-surface px-1 font-sans text-[11px] font-medium text-ink-3",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Badge({
  color,
  className,
  children,
  ...props
}: ComponentProps<"span"> & { color?: string | null }) {
  return (
    <span
      style={color ? colorStyle(color) : undefined}
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1 truncate rounded-full px-2 text-[12px] font-medium",
        color ? "tint" : "bg-surface-2 text-ink-2",
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function ColorDot({ color, className }: { color: string | null | undefined; className?: string }) {
  return <span aria-hidden style={colorStyle(color)} className={cn("inline-block size-2.5 shrink-0 rounded-full fill-c", className)} />;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-[12px] font-semibold text-accent-ink",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-[70] rounded-[8px] bg-ink px-2 py-1 text-[12px] font-medium text-bg shadow-pop data-[state=closed]:animate-fade-out data-[state=delayed-open]:animate-fade-in"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider delayDuration={350} skipDelayDuration={150}>
      {children}
    </T.Provider>
  );
}
