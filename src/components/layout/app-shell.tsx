"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { TimerEngine } from "@/components/focus/timer-engine";
import { useHotkey } from "@/lib/hooks/use-media";
import { useUi } from "@/stores/ui";
import { CommandPalette } from "./command-palette";
import { MobileTabBar, MobileTopBar, MoreSheet } from "./mobile";
import { QuickAddHost } from "./quick-add";
import { Sidebar } from "./sidebar";

function GlobalHotkeys() {
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const openQuickAdd = useUi((s) => s.openQuickAdd);
  const router = useRouter();
  useHotkey("k", (e) => {
    e.preventDefault();
    setPaletteOpen(true);
  }, { meta: true, allowInInputs: true });
  useHotkey("/", (e) => {
    e.preventDefault();
    setPaletteOpen(true);
  });
  useHotkey("n", (e) => {
    e.preventDefault();
    openQuickAdd({ kind: "task" });
  });
  useHotkey("g", () => router.push("/dashboard"));
  return null;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-[10px] focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
      <MobileTabBar />
      <MoreSheet />
      <CommandPalette />
      <QuickAddHost />
      <TimerEngine />
      <GlobalHotkeys />
    </div>
  );
}

/** Static placeholder with the same layout as the shell, sent before the user is known. */
export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh">
      <aside className="hidden h-dvh w-[248px] shrink-0 flex-col gap-3 border-r border-line bg-surface/60 px-3 pt-5 lg:flex">
        <div className="skeleton mx-2 mb-4 h-8 w-28 rounded-[10px]" />
        <div className="skeleton h-9 rounded-[10px]" />
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="skeleton mx-1 h-7 rounded-[8px]" style={{ width: `${70 - (i % 3) * 12}%` }} />
        ))}
      </aside>
      <div className="flex-1">
        <div className="h-14 border-b border-line lg:hidden" />
        <div className="mx-auto max-w-[1100px] px-4 pt-8 sm:px-6">
          <div className="skeleton mb-3 h-8 w-56 rounded-[10px]" />
          <div className="skeleton mb-8 h-4 w-80 max-w-full rounded-[8px]" />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="skeleton h-56 rounded-panel" />
            <div className="skeleton h-56 rounded-panel" />
          </div>
        </div>
      </div>
    </div>
  );
}
