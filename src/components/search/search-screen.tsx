"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/misc";
import { Page, PageHeader } from "@/components/ui/page";
import type { SearchResult } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { describeDue, shortDate, timeLabel } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useSearch } from "@/lib/queries/search";
import { SEARCH_KIND_META, SEARCH_KIND_ORDER, searchHref } from "@/lib/search";
import { groupBy } from "@/lib/utils";

function detail(r: SearchResult, today: string) {
  if (r.ref_time) return `${shortDate(new Date(r.ref_time), today)}, ${timeLabel(new Date(r.ref_time))}`;
  if (r.ref_date) return r.kind === "transaction" || r.kind === "note" ? shortDate(new Date(`${r.ref_date}T12:00:00`), today) : describeDue(r.ref_date, today).label;
  return null;
}

export function SearchScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const today = useToday();
  const [q, setQ] = useState(params.get("q") ?? "");
  const deferred = useDeferredValue(q.trim());
  const results = useSearch(deferred, 20);
  const grouped = groupBy(results.data ?? [], (r) => r.kind);

  return (
    <Page>
      <PageHeader title="Search" description="Everything in one place: tasks, notes, events, deadlines, goals, habits and money." />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          router.replace(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
        className="relative mb-6"
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search for anything"
          aria-label="Search"
          className="h-14 w-full rounded-[16px] border border-line bg-surface pl-12 pr-4 text-[16px] outline-none focus:border-accent focus:ring-3 focus:ring-accent/15"
        />
      </form>
      {!deferred ? (
        <EmptyState icon={Search} title="Search everything" description="Type a word from a task, a note's text, an event, a deadline or a transaction." />
      ) : results.isError ? (
        <ErrorState message="Search failed." onRetry={() => results.refetch()} />
      ) : results.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : (results.data ?? []).length === 0 ? (
        <EmptyState icon={Search} title={`No results for "${deferred}"`} description="Try a shorter or different word." />
      ) : (
        <div className="space-y-6">
          {SEARCH_KIND_ORDER.filter((k) => grouped.has(k)).map((kind) => {
            const meta = SEARCH_KIND_META[kind];
            const Icon = meta.icon;
            return (
              <section key={kind}>
                <h2 className="mb-2 text-[13px] font-semibold text-ink-2">
                  {meta.label} <span className="font-normal text-ink-3">{grouped.get(kind)!.length}</span>
                </h2>
                <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
                  {grouped.get(kind)!.map((r) => (
                    <li key={r.id}>
                      <Link href={searchHref(r)} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60">
                        <span style={colorStyle(r.color)} className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] tint">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{r.title}</span>
                          {r.snippet ? <span className="block truncate text-[12px] text-ink-3">{r.snippet}</span> : null}
                        </span>
                        {detail(r, today) ? <span className="shrink-0 text-[12px] text-ink-3">{detail(r, today)}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}
