"use client";

import { NotebookPen, Pin, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ClientOnly } from "@/components/ui/client-only";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/misc";
import { shortDate, timeLabel, toDateKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useCreateNote, useNotes, type NoteSummary } from "@/lib/queries/notes";
import { useSearch } from "@/lib/queries/search";
import { cn, plural } from "@/lib/utils";

function noteDate(iso: string, today: string) {
  const d = new Date(iso);
  return toDateKey(d) === today ? timeLabel(d) : shortDate(d, today);
}

/**
 * Frame for the notes section: list on the left, the open note (or index) on the right.
 * The frame itself renders on the server so each page segment can stream its own
 * skeleton; the list and the pages render in the browser (ClientOnly).
 */
export function NotesShell({ children }: { children: ReactNode }) {
  const params = useParams<{ id?: string }>();
  const activeId = params?.id;
  return (
    <div className="mx-auto flex w-full max-w-[1400px] lg:h-dvh">
      <aside
        className={cn(
          "flex w-full flex-col border-line lg:w-[320px] lg:shrink-0 lg:border-r",
          activeId ? "hidden lg:flex" : "flex",
        )}
      >
        <ClientOnly fallback={<NotesListSkeleton />}>
          <NotesList activeId={activeId} />
        </ClientOnly>
      </aside>
      <section
        className={cn(
          "min-w-0 flex-1 lg:overflow-y-auto",
          activeId ? "block" : "hidden lg:block",
        )}
      >
        {children}
      </section>
    </div>
  );
}

function NotesListSkeleton() {
  return (
    <div className="space-y-2 px-4 pt-5 lg:pt-8">
      <Skeleton className="mb-4 h-8 w-32" />
      <Skeleton className="h-10 rounded-control" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-[72px] rounded-[12px]" />
      ))}
    </div>
  );
}

function NotesList({ activeId }: { activeId?: string }) {
  const router = useRouter();
  const today = useToday();
  const notes = useNotes();
  const createNote = useCreateNote();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const deferred = useDeferredValue(query.trim());
  const fullText = useSearch(deferred.length >= 2 ? deferred : "", 20);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes.data ?? [])
      for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [notes.data]);

  const visible = useMemo(() => {
    let list = notes.data ?? [];
    if (tag) list = list.filter((n) => n.tags.includes(tag));
    const q = deferred.toLowerCase();
    if (q) {
      const hits = new Set(
        (fullText.data ?? []).filter((r) => r.kind === "note").map((r) => r.id),
      );
      list = list.filter(
        (n) =>
          hits.has(n.id) ||
          n.title.toLowerCase().includes(q) ||
          n.preview.toLowerCase().includes(q) ||
          n.tags.some((t) => t.includes(q)),
      );
    }
    return list;
  }, [notes.data, tag, deferred, fullText.data]);

  const newNote = () =>
    createNote.mutate(
      { tags: tag ? [tag] : [] },
      { onSuccess: (n) => router.push(`/notes/${n.id}`) },
    );

  return (
    <>
      <div className="px-4 pb-3 pt-5 lg:pt-8">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em]">
            Notes
          </h1>
          <Button size="sm" onClick={newNote} loading={createNote.isPending}>
            <Plus /> New
          </Button>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles and text"
            aria-label="Search notes"
            className="h-10 w-full rounded-control border border-line bg-surface pl-9 pr-9 text-[15px] outline-none focus:border-accent focus:ring-3 focus:ring-accent/15 sm:text-sm"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        {allTags.length > 0 ? (
          <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTag(tag === t ? null : t)}
                className={cn(
                  "h-7 shrink-0 rounded-full px-2.5 text-[12px] font-medium transition-colors",
                  tag === t
                    ? "bg-accent text-accent-ink"
                    : "bg-surface-2 text-ink-2 hover:bg-surface-3",
                )}
              >
                #{t}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-28 lg:pb-6">
        {notes.isError ? (
          <div className="px-2">
            <ErrorState
              message="Your notes could not be loaded."
              onRetry={() => notes.refetch()}
            />
          </div>
        ) : notes.isPending ? (
          <div className="space-y-2 px-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[72px] rounded-[12px]" />
            ))}
          </div>
        ) : (notes.data ?? []).length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title="Your first note"
            description="Class notes, ideas, lists: they autosave as you type and are searchable from anywhere."
            action={<Button onClick={newNote}>Write a note</Button>}
          />
        ) : visible.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-2">
            No notes match. Try another word
            {tag ? " or clear the tag filter" : ""}.
          </p>
        ) : (
          <>
            <p className="px-3 pb-1 text-[12px] text-ink-3">
              {plural(visible.length, "note")}
            </p>
            <ul className="space-y-0.5">
              {visible.map((n) => (
                <NoteRow
                  key={n.id}
                  note={n}
                  active={n.id === activeId}
                  today={today}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function NoteRow({
  note,
  active,
  today,
}: {
  note: NoteSummary;
  active: boolean;
  today: string;
}) {
  return (
    <li>
      <Link
        href={`/notes/${note.id}`}
        aria-current={active ? "page" : undefined}
        className={cn(
          "block rounded-[12px] px-3 py-2.5 transition-colors",
          active ? "bg-surface-2 ring-1 ring-line" : "hover:bg-surface-2/60",
        )}
      >
        <div className="flex items-center gap-2">
          {note.pinned ? (
            <Pin
              className="size-3.5 shrink-0 text-accent"
              fill="currentColor"
            />
          ) : null}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm font-semibold",
              !note.title && "text-ink-3",
            )}
          >
            {note.title || "Untitled note"}
          </span>
          <span className="shrink-0 text-[12px] tabular text-ink-3">
            {noteDate(note.updated_at, today)}
          </span>
        </div>
        <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-2">
          {note.preview || "No text yet"}
        </p>
        {note.tags.length > 0 ? (
          <p className="mt-1 truncate text-[12px] text-ink-3">
            {note.tags.map((t) => `#${t}`).join("  ")}
          </p>
        ) : null}
      </Link>
    </li>
  );
}

export function NotesIndex() {
  const createNote = useCreateNote();
  const router = useRouter();
  return (
    <div className="flex h-full items-center justify-center p-8">
      <EmptyState
        icon={NotebookPen}
        title="Pick a note or start a new one"
        description="Everything autosaves. Use checklists, headings and links from the toolbar."
        action={
          <Button
            onClick={() =>
              createNote.mutate(
                {},
                { onSuccess: (n) => router.push(`/notes/${n.id}`) },
              )
            }
            loading={createNote.isPending}
          >
            <Plus /> New note
          </Button>
        }
      />
    </div>
  );
}
