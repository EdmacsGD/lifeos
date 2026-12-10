"use client";

import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import { CalendarPlus, CornerDownLeft, ListPlus, Monitor, Moon, NotebookPen, Receipt, Search, Sun, Timer } from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Kbd } from "@/components/ui/misc";
import { Spinner } from "@/components/ui/spinner";
import type { SearchResult } from "@/lib/database.types";
import { describeDue, fromDateKey, shortDate, timeLabel } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useCreateNote } from "@/lib/queries/notes";
import { useSearch } from "@/lib/queries/search";
import { SEARCH_KIND_META, SEARCH_KIND_ORDER, searchHref } from "@/lib/search";
import { colorStyle } from "@/lib/colors";
import { cn, groupBy } from "@/lib/utils";
import { useUi } from "@/stores/ui";
import { NAV_ITEMS, SETTINGS_ITEM } from "./nav";

type Action = { id: string; label: string; keywords: string; icon: ReactNode; run: () => void };

function resultDetail(r: SearchResult, today: string): string | null {
  const meta = (r.meta ?? {}) as Record<string, unknown>;
  if (r.kind === "task") {
    if (meta.completed) return "Completed";
    return r.ref_date ? describeDue(r.ref_date, today).label : ((meta.list as string | null) ?? "Inbox");
  }
  if (r.kind === "event" && r.ref_time) {
    const d = new Date(r.ref_time);
    return `${shortDate(d, today)}${meta.all_day ? "" : `, ${timeLabel(d)}`}`;
  }
  if ((r.kind === "study_item" || r.kind === "goal") && r.ref_date) return describeDue(r.ref_date, today).label;
  if (r.kind === "transaction" && r.ref_date) return shortDate(fromDateKey(r.ref_date), today);
  return null;
}

const itemClass =
  "flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-ink outline-none data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:shrink-0";

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const openQuickAdd = useUi((s) => s.openQuickAdd);
  const router = useRouter();
  const { setTheme } = useTheme();
  const createNote = useCreateNote();
  const today = useToday();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const search = useSearch(deferred);

  const setOpen = (next: boolean) => {
    setPaletteOpen(next);
    if (!next) setQuery("");
  };

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const actions: Action[] = useMemo(
    () => [
      { id: "new-task", label: "New task", keywords: "add todo create", icon: <ListPlus />, run: () => openQuickAdd({ kind: "task" }) },
      { id: "new-event", label: "New event", keywords: "add calendar meeting create", icon: <CalendarPlus />, run: () => openQuickAdd({ kind: "event" }) },
      {
        id: "new-note",
        label: "New note",
        keywords: "write create",
        icon: <NotebookPen />,
        run: () => {
          setOpen(false);
          createNote.mutate({}, { onSuccess: (n) => router.push(`/notes/${n.id}`) });
        },
      },
      { id: "new-expense", label: "Log an expense", keywords: "money spend add transaction", icon: <Receipt />, run: () => openQuickAdd({ kind: "expense" }) },
      { id: "focus", label: "Start a focus session", keywords: "pomodoro timer", icon: <Timer />, run: () => go("/focus?start=1") },
      { id: "theme-light", label: "Light theme", keywords: "appearance", icon: <Sun />, run: () => setTheme("light") },
      { id: "theme-dark", label: "Dark theme", keywords: "appearance night", icon: <Moon />, run: () => setTheme("dark") },
      { id: "theme-system", label: "Match system theme", keywords: "appearance auto", icon: <Monitor />, run: () => setTheme("system") },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openQuickAdd, setTheme],
  );

  const q = query.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);
  const pages = [...NAV_ITEMS, SETTINGS_ITEM].filter((p) => matches(`${p.label} ${p.description}`));
  const visibleActions = actions.filter((a) => matches(`${a.label} ${a.keywords}`));
  const results = q ? (search.data ?? []) : [];
  const grouped = groupBy(results, (r) => r.kind);
  const hasAny = pages.length + visibleActions.length + results.length > 0;

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)] backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <D.Content
          className="fixed left-1/2 top-3 z-[60] w-[calc(100vw-24px)] max-w-[620px] -translate-x-1/2 overflow-hidden rounded-panel border border-line bg-surface shadow-pop outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in sm:top-[12vh]"
          aria-describedby={undefined}
        >
          <D.Title className="sr-only">Search and commands</D.Title>
          <Command shouldFilter={false} loop label="Search and commands">
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="size-[18px] text-ink-3" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search everything or type a command"
                className="h-14 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3"
              />
              {search.isFetching && q ? <Spinner className="text-ink-3" /> : <Kbd>Esc</Kbd>}
            </div>
            <Command.List className="max-h-[min(62dvh,460px)] overflow-y-auto overscroll-contain p-2">
              {!hasAny && !search.isFetching ? (
                <div className="px-4 py-10 text-center text-sm text-ink-2">
                  Nothing matches &ldquo;{query}&rdquo;. Try a shorter word.
                </div>
              ) : null}
              {SEARCH_KIND_ORDER.filter((k) => grouped.has(k)).map((kind) => {
                const meta = SEARCH_KIND_META[kind];
                const Icon = meta.icon;
                return (
                  <Command.Group
                    key={kind}
                    heading={meta.label}
                    className="mb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3"
                  >
                    {grouped.get(kind)!.map((r) => {
                      const detail = resultDetail(r, today);
                      return (
                        <Command.Item key={`${r.kind}-${r.id}`} value={`${r.kind}-${r.id}`} onSelect={() => go(searchHref(r))} className={itemClass}>
                          <span style={colorStyle(r.color)} className="inline-flex size-7 items-center justify-center rounded-[8px] tint">
                            <Icon />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={cn(
                                "block truncate font-medium",
                                r.kind === "task" && (r.meta as { completed?: boolean })?.completed && "text-ink-3 line-through",
                              )}
                            >
                              {r.title}
                            </span>
                            {r.snippet ? <span className="block truncate text-[12px] text-ink-3">{r.snippet}</span> : null}
                          </span>
                          {detail ? <span className="shrink-0 text-[12px] text-ink-3">{detail}</span> : null}
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                );
              })}
              {q && results.length > 0 ? (
                <Command.Item value="all-results" onSelect={() => go(`/search?q=${encodeURIComponent(query.trim())}`)} className={itemClass}>
                  <Search className="text-ink-3" />
                  <span className="flex-1">See all results for &ldquo;{query.trim()}&rdquo;</span>
                  <CornerDownLeft className="text-ink-3" />
                </Command.Item>
              ) : null}
              {visibleActions.length > 0 ? (
                <Command.Group heading="Actions" className="mb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3">
                  {visibleActions.map((a) => (
                    <Command.Item
                      key={a.id}
                      value={a.id}
                      onSelect={() => {
                        setOpen(false);
                        a.run();
                      }}
                      className={itemClass}
                    >
                      <span className="text-ink-3">{a.icon}</span>
                      {a.label}
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              {pages.length > 0 ? (
                <Command.Group heading="Go to" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3">
                  {pages.map((p) => {
                    const Icon = p.icon;
                    return (
                      <Command.Item key={p.href} value={`page-${p.href}`} onSelect={() => go(p.href)} className={itemClass}>
                        <Icon className="text-ink-3" />
                        <span className="flex-1">{p.label}</span>
                        <span className="text-[12px] text-ink-3">{p.description}</span>
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              ) : null}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
