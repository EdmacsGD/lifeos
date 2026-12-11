"use client";

import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { Placeholder } from "@tiptap/extensions";
import {
  ArrowLeft, Bold, CheckCircle2, ChevronDown, CloudOff, Code, Download, Heading1, Heading2, Heading3, Italic, Link2,
  List, ListChecks, ListOrdered, LoaderCircle, MoreHorizontal, Pilcrow, Pin, PinOff, Quote, Redo2, SquareCode,
  Strikethrough, Trash2, Undo2, X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/menu";
import { Skeleton, Tooltip } from "@/components/ui/misc";
import type { Note } from "@/lib/database.types";
import { timeLabel, LOCALE } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";
import { useDeleteNote, useNote, useSaveNote, type NoteDraft } from "@/lib/queries/notes";
import { cn, downloadFile } from "@/lib/utils";

const MAX_CONTENT = 500_000;

type SaveStatus = { state: "saved"; at: Date | null } | { state: "dirty" } | { state: "saving" } | { state: "error"; message: string };

/** Reads the note id from the URL (/notes/[id]). */
function countWords(editor: Editor) {
  const doc = editor.state.doc;
  return doc.textBetween(0, doc.content.size, " ", " ").split(/\s+/).filter(Boolean).length;
}

export function NoteEditorFromRoute() {
  const params = useParams<{ id: string }>();
  return <NoteEditor id={params.id} />;
}

export function NoteEditor({ id }: { id: string }) {
  const note = useNote(id);
  if (note.isPending) {
    return (
      <div className="mx-auto max-w-[760px] space-y-4 px-5 py-10">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    );
  }
  if (note.isError || !note.data) {
    return (
      <div className="p-8">
        <EmptyState
          icon={CloudOff}
          title={note.isError ? "This note could not be loaded" : "This note does not exist"}
          description={note.isError ? errorMessage(note.error) : "It may have been deleted on another device."}
          action={
            <Button asChild variant="secondary">
              <Link href="/notes">Back to notes</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return <LoadedEditor key={id} note={note.data} />;
}

function LoadedEditor({ note }: { note: Note }) {
  const router = useRouter();
  const confirm = useConfirm();
  const save = useSaveNote(note.id);
  const remove = useDeleteNote();
  const [title, setTitle] = useState(note.title);
  const [tags, setTags] = useState<string[]>(note.tags);
  const [pinned, setPinned] = useState(note.pinned);
  const [status, setStatus] = useState<SaveStatus>({ state: "saved", at: null });

  const pending = useRef<Partial<NoteDraft>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    saveRef.current = save;
  });

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const draft = pending.current;
    if (Object.keys(draft).length === 0) return;
    pending.current = {};
    setStatus({ state: "saving" });
    try {
      await saveRef.current.mutateAsync(draft);
      if (Object.keys(pending.current).length === 0) setStatus({ state: "saved", at: new Date() });
    } catch (error) {
      // Keep the unsaved changes and try again shortly.
      pending.current = { ...draft, ...pending.current };
      setStatus({ state: "error", message: errorMessage(error, "Not saved yet") });
      timer.current = setTimeout(() => void flushRef.current(), 4000);
    }
  }, []);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const queue = useCallback(
    (patch: Partial<NoteDraft>) => {
      pending.current = { ...pending.current, ...patch };
      setStatus({ state: "dirty" });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          protocols: ["http", "https", "mailto"],
          isAllowedUri: (url, ctx) => ctx.defaultValidate(url) && /^(https?:|mailto:)/i.test(url),
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "Start writing. Type - for a list, [] for a checklist, # for a heading." }),
    ],
    content: note.content || "",
    editorProps: { attributes: { class: "rich text-[16px] sm:text-[15.5px]", "aria-label": "Note text" } },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      if (html.length > MAX_CONTENT) {
        setStatus({ state: "error", message: "This note is too long to save. Split it into two notes." });
        return;
      }
      queue({ content: html, content_text: editor.getText({ blockSeparator: "\n" }).slice(0, 200_000) });
    },
  });

  // Save whatever is left when leaving the note, and warn before closing the tab with unsaved text.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length > 0) {
        void flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      void flush();
    };
  }, [flush]);

  // useEditorState only refreshes on the first transaction after the editor appears,
  // so until then the count is read from the editor directly (else a loaded note shows 0).
  const liveWords = useEditorState({
    editor,
    selector: (ctx) => (ctx.editor ? countWords(ctx.editor) : null),
  });
  const words = liveWords ?? (editor ? countWords(editor) : 0);

  const onDelete = async () => {
    if (!(await confirm({ title: "Delete this note?", description: "You can undo right after.", confirmLabel: "Delete", destructive: true }))) return;
    pending.current = {};
    remove.mutate({ ...note, title, tags, pinned, content: editor?.getHTML() ?? note.content, content_text: editor?.getText() ?? note.content_text });
    router.push("/notes");
  };

  const fileName = (title.trim() || "note").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60) || "note";

  return (
    <div className="flex h-full flex-col">
      <div className="sticky top-14 z-20 flex items-center gap-1 border-b border-line bg-bg/85 px-2 py-1.5 backdrop-blur-xl lg:top-0 lg:px-4">
        <Button asChild variant="ghost" size="icon-sm" className="lg:hidden" aria-label="All notes">
          <Link href="/notes">
            <ArrowLeft />
          </Link>
        </Button>
        <Toolbar editor={editor} />
        <SaveIndicator status={status} onRetry={() => void flush()} />
        <Tooltip content={pinned ? "Unpin" : "Pin to top"}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={pinned ? "Unpin note" : "Pin note"}
            aria-pressed={pinned}
            onClick={() => {
              setPinned(!pinned);
              queue({ pinned: !pinned });
            }}
          >
            {pinned ? <PinOff /> : <Pin />}
          </Button>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Note actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => downloadFile(`${fileName}.txt`, `${title}\n\n${editor?.getText({ blockSeparator: "\n\n" }) ?? ""}`, "text/plain;charset=utf-8")}>
              <Download /> Download as text
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                downloadFile(
                  `${fileName}.html`,
                  `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title><h1>${escapeHtml(title)}</h1>${editor?.getHTML() ?? ""}`,
                  "text/html;charset=utf-8",
                )
              }
            >
              <Download /> Download as HTML
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={onDelete}>
              <Trash2 /> Delete note
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mx-auto w-full max-w-[760px] flex-1 px-5 pb-32 pt-8 sm:px-8 lg:pb-16">
        <textarea
          value={title}
          rows={1}
          onChange={(e) => {
            const v = e.target.value.replace(/\n/g, " ").slice(0, 200);
            setTitle(v);
            queue({ title: v });
            e.target.style.height = "auto";
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor?.commands.focus("start");
            }
          }}
          placeholder="Untitled note"
          aria-label="Note title"
          className="w-full resize-none overflow-hidden bg-transparent font-display text-[30px] font-semibold leading-tight tracking-[-0.025em] outline-none placeholder:text-ink-3/60 sm:text-[34px]"
        />
        <TagEditor
          tags={tags}
          onChange={(next) => {
            setTags(next);
            queue({ tags: next });
          }}
        />
        <div className="mt-6">
          <EditorContent editor={editor} />
        </div>
        <p className="mt-10 text-[12px] text-ink-3">
          {words} {words === 1 ? "word" : "words"}, created {new Date(note.created_at).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" })}
        </p>
      </div>
    </div>
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  return (
    <span className="ml-auto mr-1 inline-flex shrink-0 items-center gap-1.5 text-[12px] text-ink-3" aria-live="polite">
      {status.state === "saving" || status.state === "dirty" ? (
        <>
          <LoaderCircle className="size-3.5 animate-spin" /> <span className="hidden sm:inline">Saving</span>
        </>
      ) : status.state === "error" ? (
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-danger" title={status.message}>
          <CloudOff className="size-3.5" /> <span className="hidden sm:inline">Not saved. Retry</span>
        </button>
      ) : status.at ? (
        <>
          <CheckCircle2 className="size-3.5 text-success" /> <span className="hidden sm:inline">Saved {timeLabel(status.at)}</span>
        </>
      ) : null}
    </span>
  );
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const t = raw.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-").slice(0, 30);
    if (!t || tags.includes(t) || tags.length >= 20) return setDraft("");
    onChange([...tags, t]);
    setDraft("");
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <span key={t} className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-2 pl-2.5 pr-1 text-[12.5px] font-medium text-ink-2">
          #{t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))} className="inline-flex size-5 items-center justify-center rounded-full hover:bg-surface-3">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(",") || v.endsWith(" ")) add(v.slice(0, -1));
          else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={() => draft && add(draft)}
        placeholder={tags.length ? "" : "Add tags"}
        aria-label="Add tag"
        className="h-7 w-24 bg-transparent text-[13px] outline-none placeholder:text-ink-3"
      />
    </div>
  );
}

function ToolButton({ label, active, onClick, children, disabled }: { label: string; active?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] transition-colors disabled:opacity-40 [&_svg]:size-4",
          active ? "bg-accent/14 text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function Toolbar({ editor }: { editor: Editor | null }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            h1: e.isActive("heading", { level: 1 }),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            strike: e.isActive("strike"),
            code: e.isActive("code"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            task: e.isActive("taskList"),
            quote: e.isActive("blockquote"),
            codeBlock: e.isActive("codeBlock"),
            link: e.isActive("link"),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });
  if (!editor || !s) return <div className="h-8 flex-1" />;
  const chain = () => editor.chain().focus();
  const blockLabel = s.h1 ? "Heading 1" : s.h2 ? "Heading 2" : s.h3 ? "Heading 3" : "Text";

  return (
    <div className="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] px-2 text-[13px] font-medium text-ink-2 hover:bg-surface-2">
            {blockLabel}
            <ChevronDown className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => chain().setParagraph().run()}>
            <Pilcrow /> Text
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => chain().toggleHeading({ level: 1 }).run()}>
            <Heading1 /> Heading 1
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => chain().toggleHeading({ level: 2 }).run()}>
            <Heading2 /> Heading 2
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => chain().toggleHeading({ level: 3 }).run()}>
            <Heading3 /> Heading 3
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
      <ToolButton label="Bold (Ctrl B)" active={s.bold} onClick={() => chain().toggleBold().run()}>
        <Bold />
      </ToolButton>
      <ToolButton label="Italic (Ctrl I)" active={s.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic />
      </ToolButton>
      <ToolButton label="Strikethrough" active={s.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough />
      </ToolButton>
      <ToolButton label="Inline code" active={s.code} onClick={() => chain().toggleCode().run()}>
        <Code />
      </ToolButton>
      <LinkButton editor={editor} active={s.link} />
      <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
      <ToolButton label="Bullet list" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>
        <List />
      </ToolButton>
      <ToolButton label="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered />
      </ToolButton>
      <ToolButton label="Checklist" active={s.task} onClick={() => chain().toggleTaskList().run()}>
        <ListChecks />
      </ToolButton>
      <ToolButton label="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote />
      </ToolButton>
      <ToolButton label="Code block" active={s.codeBlock} onClick={() => chain().toggleCodeBlock().run()}>
        <SquareCode />
      </ToolButton>
      <span className="mx-1 hidden h-5 w-px shrink-0 bg-line sm:block" aria-hidden />
      <span className="hidden sm:contents">
        <ToolButton label="Undo (Ctrl Z)" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Redo" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 />
        </ToolButton>
      </span>
    </div>
  );
}

function LinkButton({ editor, active }: { editor: Editor; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const apply = () => {
    const value = url.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setOpen(false);
      return;
    }
    const href = /^(https?:|mailto:)/i.test(value) ? value : `https://${value}`;
    try {
      new URL(href);
    } catch {
      return setError("That does not look like a web address.");
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
          setError(null);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Link"
          aria-pressed={active}
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] transition-colors [&_svg]:size-4",
            active ? "bg-accent/14 text-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
          )}
        >
          <Link2 />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
          className="space-y-2"
        >
          <input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            aria-label="Link address"
            className="h-9 w-full rounded-[9px] border border-line bg-surface-2 px-2.5 text-sm outline-none focus:border-accent"
          />
          {error ? <p className="text-[12px] text-danger">{error}</p> : null}
          <div className="flex justify-end gap-1.5">
            {active ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  editor.chain().focus().extendMarkRange("link").unsetLink().run();
                  setOpen(false);
                }}
              >
                Remove
              </Button>
            ) : null}
            <Button type="submit" size="sm">
              Apply
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
