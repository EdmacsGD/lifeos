"use client";

import { CalendarPlus, ListPlus, NotebookPen, Plus, Receipt, Search, Timer } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { Avatar, Kbd } from "@/components/ui/misc";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { useCreateNote } from "@/lib/queries/notes";
import { cn } from "@/lib/utils";
import { useUi } from "@/stores/ui";
import { NAV_GROUPS, SETTINGS_ITEM, isActive, type NavItem } from "./nav";
import { TimerPill } from "./timer-pill";
import { UserMenu, useDisplayName } from "./user-menu";

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium transition-colors",
        active ? "text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
      )}
    >
      {active ? (
        <motion.span
          layoutId="sidebar-active"
          transition={{ type: "spring", stiffness: 520, damping: 40 }}
          className="absolute inset-0 rounded-[10px] bg-surface-2 ring-1 ring-line"
        />
      ) : null}
      <Icon className={cn("relative size-[18px]", active ? "text-accent" : "text-ink-3")} strokeWidth={active ? 2.2 : 1.9} />
      <span className="relative">{item.label}</span>
    </Link>
  );
}

export function NewMenu({ children }: { children: React.ReactNode }) {
  const openQuickAdd = useUi((s) => s.openQuickAdd);
  const createNote = useCreateNote();
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuItem onSelect={() => openQuickAdd({ kind: "task" })}>
          <ListPlus /> Task
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openQuickAdd({ kind: "event" })}>
          <CalendarPlus /> Event
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => createNote.mutate({}, { onSuccess: (note) => router.push(`/notes/${note.id}`) })}
        >
          <NotebookPen /> Note
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openQuickAdd({ kind: "expense" })}>
          <Receipt /> Expense
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/focus")}>
          <Timer /> Focus session
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const name = useDisplayName();

  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line bg-surface/60 px-3 pb-3 pt-5 lg:flex">
      <Link href="/dashboard" className="mb-5 px-2" aria-label="LIFEOS dashboard">
        <Logo />
      </Link>

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-9 flex-1 items-center gap-2 rounded-[10px] border border-line bg-surface px-2.5 text-[13px] text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left">Search</span>
          <Kbd>Ctrl K</Kbd>
        </button>
        <NewMenu>
          <button
            type="button"
            aria-label="Create"
            className="inline-flex size-9 items-center justify-center rounded-[10px] bg-accent text-accent-ink shadow-soft transition-colors hover:bg-accent-hover"
          >
            <Plus className="size-[18px]" strokeWidth={2.4} />
          </button>
        </NewMenu>
      </div>

      <nav aria-label="Main" className="-mx-1 flex flex-1 flex-col gap-0.5 overflow-y-auto px-1">
        {NAV_GROUPS.map((group, i) => (
          <div key={i} className={cn("flex flex-col gap-0.5", i > 0 && "mt-2 border-t border-line pt-2")}>
            {group.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} />
            ))}
          </div>
        ))}
      </nav>

      <TimerPill className="mb-2 self-start" />

      <NavLink item={SETTINGS_ITEM} pathname={pathname} />
      <UserMenu side="top">
        <button
          type="button"
          className="mt-1 flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-surface-2"
        >
          <Avatar name={name} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
        </button>
      </UserMenu>
    </aside>
  );
}
