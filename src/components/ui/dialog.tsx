"use client";

import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

/**
 * On phones the dialog slides up as a bottom sheet; from the sm breakpoint it is a
 * centred panel. One component, so every form behaves the same on every screen.
 */
export function DialogContent({
  title,
  description,
  children,
  footer,
  size = "md",
  className,
  hideTitle,
  onOpenAutoFocus,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
  hideTitle?: boolean;
  onOpenAutoFocus?: (event: Event) => void;
}) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
      <D.Content
        onOpenAutoFocus={onOpenAutoFocus}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-[22px] border border-line bg-surface shadow-pop outline-none",
          "data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in",
          "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-[10vh] sm:max-h-[80vh] sm:w-[92vw] sm:-translate-x-1/2 sm:rounded-panel",
          "sm:data-[state=closed]:animate-pop-out sm:data-[state=open]:animate-pop-in",
          size === "sm" && "sm:max-w-[420px]",
          size === "md" && "sm:max-w-[540px]",
          size === "lg" && "sm:max-w-[720px]",
          className,
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" aria-hidden />
        <div className={cn("flex items-start gap-3 px-5 pt-4 sm:px-6 sm:pt-5", hideTitle && "sr-only")}>
          <div className="min-w-0 flex-1">
            <D.Title className="font-display text-[19px] font-semibold leading-tight tracking-[-0.01em]">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-sm text-ink-2">{description}</D.Description> : null}
          </div>
          <D.Close
            className="-mr-2 -mt-1 inline-flex size-9 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
            aria-label="Close"
          >
            <X className="size-[18px]" />
          </D.Close>
        </div>
        {!description ? <D.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</D.Description> : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4 sm:px-6">{children}</div>
        {footer ? (
          <div className="safe-bottom flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3 sm:px-6">
            {footer}
          </div>
        ) : (
          <div className="safe-bottom shrink-0" />
        )}
      </D.Content>
    </D.Portal>
  );
}
