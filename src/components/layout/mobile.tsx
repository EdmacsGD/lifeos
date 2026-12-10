"use client";

import { Dialog as D } from "radix-ui";
import { CalendarDays, LayoutDashboard, ListTodo, LogOut, Menu, Plus, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeSegmented } from "@/components/app/theme-toggle";
import { Avatar } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { useUi } from "@/stores/ui";
import { NAV_ITEMS, SETTINGS_ITEM, isActive, pageTitle } from "./nav";
import { NewMenu } from "./sidebar";
import { TimerPill } from "./timer-pill";
import { UserMenu, useDisplayName, useSignOut } from "./user-menu";

export function MobileTopBar() {
  const pathname = usePathname();
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const name = useDisplayName();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/80 px-4 backdrop-blur-xl lg:hidden">
      <h1 className="min-w-0 flex-1 truncate font-display text-[19px] font-semibold tracking-[-0.02em]">{pageTitle(pathname)}</h1>
      <TimerPill />
      <button
        type="button"
        aria-label="Search"
        onClick={() => setPaletteOpen(true)}
        className="inline-flex size-10 items-center justify-center rounded-full text-ink-2 hover:bg-surface-2"
      >
        <Search className="size-5" />
      </button>
      <Link
        href="/assistant"
        aria-label="Assistant"
        className="inline-flex size-10 items-center justify-center rounded-full text-ink-2 hover:bg-surface-2"
      >
        <Sparkles className="size-5" />
      </Link>
      <UserMenu>
        <button type="button" aria-label="Account" className="rounded-full">
          <Avatar name={name} />
        </button>
      </UserMenu>
    </header>
  );
}

const TABS = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", icon: ListTodo },
  null,
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
] as const;

export function MobileTabBar() {
  const pathname = usePathname();
  const setMoreOpen = useUi((s) => s.setMoreOpen);
  const moreActive = !TABS.some((t) => t && isActive(pathname, t.href));
  return (
    <nav
      aria-label="Main"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/90 backdrop-blur-xl lg:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-2">
        {TABS.map((tab) => {
          if (!tab) {
            return (
              <div key="new" className="flex justify-center">
                <NewMenu>
                  <button
                    type="button"
                    aria-label="Create"
                    className="inline-flex size-12 items-center justify-center rounded-[16px] bg-accent text-accent-ink shadow-pop transition-transform active:scale-95"
                  >
                    <Plus className="size-6" strokeWidth={2.4} />
                  </button>
                </NewMenu>
              </div>
            );
          }
          const active = isActive(pathname, tab.href);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn("flex flex-col items-center gap-1 text-[11px] font-medium", active ? "text-accent" : "text-ink-3")}
            >
              <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.8} />
              {tab.label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn("flex flex-col items-center gap-1 text-[11px] font-medium", moreActive ? "text-accent" : "text-ink-3")}
        >
          <Menu className="size-[22px]" strokeWidth={moreActive ? 2.2 : 1.8} />
          More
        </button>
      </div>
    </nav>
  );
}

export function MoreSheet() {
  const open = useUi((s) => s.moreOpen);
  const setOpen = useUi((s) => s.setMoreOpen);
  const pathname = usePathname();
  const { signOut, pending } = useSignOut();
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in lg:hidden" />
        <D.Content className="safe-bottom fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-[22px] border border-line bg-surface px-4 pb-4 pt-2.5 shadow-pop outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in lg:hidden">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" aria-hidden />
          <D.Title className="sr-only">All sections</D.Title>
          <D.Description className="sr-only">Open any part of LIFEOS</D.Description>
          <div className="grid grid-cols-2 gap-2">
            {[...NAV_ITEMS, SETTINGS_ITEM].map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-[14px] border p-3 transition-colors",
                    active ? "border-accent/40 bg-accent/8" : "border-line hover:bg-surface-2",
                  )}
                >
                  <Icon className={cn("size-5 shrink-0", active ? "text-accent" : "text-ink-2")} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{item.label}</span>
                    <span className="block truncate text-[12px] text-ink-3">{item.description}</span>
                  </span>
                </Link>
              );
            })}
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <ThemeSegmented />
            <button
              type="button"
              disabled={pending}
              onClick={signOut}
              className="inline-flex h-9 items-center gap-2 rounded-[10px] px-3 text-sm font-medium text-ink-2 hover:bg-surface-2"
            >
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
