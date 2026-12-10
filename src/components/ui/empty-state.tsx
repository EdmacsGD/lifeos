import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Empty screens explain what goes here and offer the one action that fills them. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-14", className)}>
      <div className={cn("relative flex items-center justify-center", compact ? "size-11" : "size-16")}>
        <span className="absolute inset-0 rounded-[30%] bg-accent/10 [transform:rotate(8deg)]" />
        <span className="absolute inset-0 rounded-[30%] border border-accent/25 bg-surface [transform:rotate(-4deg)]" />
        <Icon className={cn("relative text-accent", compact ? "size-5" : "size-7")} strokeWidth={1.75} />
      </div>
      <div className={cn("max-w-sm", compact ? "space-y-0.5" : "space-y-1.5")}>
        <h3 className={cn("font-display font-semibold tracking-[-0.01em]", compact ? "text-[15px]" : "text-lg")}>{title}</h3>
        {description ? <p className="text-sm leading-relaxed text-ink-2">{description}</p> : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-panel border border-danger/30 bg-danger/5 px-6 py-8 text-center">
      <p className="text-sm text-ink">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 items-center rounded-[9px] bg-surface px-3 text-[13px] font-medium text-ink ring-1 ring-line hover:bg-surface-2"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
