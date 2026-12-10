"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { pageTitle } from "@/components/layout/nav";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  // On phones the top bar already shows the page name; a second, larger copy right
  // under it is noise, so it stays only for screen readers.
  const pathname = usePathname();
  const repeatsTopBar = typeof title === "string" && title === pageTitle(pathname ?? "");
  return (
    <header className={cn("mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3", className)}>
      <div className="min-w-0">
        <h1 className={cn("font-display text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]", repeatsTopBar && "max-lg:sr-only")}>{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Shell every module page uses, so spacing and max width stay consistent. */
export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return (
    <div className={cn("mx-auto w-full px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-8", wide ? "max-w-[1400px]" : "max-w-[1100px]", className)}>
      {children}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <Page>
      <div className="mb-8 space-y-2">
        <div className="skeleton h-8 w-48 rounded-[10px]" />
        <div className="skeleton h-4 w-72 rounded-[8px]" />
      </div>
      <div className="grid gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton h-14 rounded-[14px]" style={{ opacity: 1 - i * 0.12 }} />
        ))}
      </div>
    </Page>
  );
}

export function Section({
  title,
  action,
  children,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("panel p-4 sm:p-5", className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
