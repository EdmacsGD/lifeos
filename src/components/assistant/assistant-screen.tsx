"use client";

import { useChat } from "@ai-sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import {
  ArrowUp, CalendarPlus, Check, CircleAlert, History, ListPlus, LoaderCircle, MessageSquarePlus, NotebookPen, Receipt, RotateCcw,
  Search, Sparkles, Square, Target, Timer, Trash2, Flame, GraduationCap,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/misc";
import { useDisplayName } from "@/components/layout/user-menu";
import { fromDateKey, shortDate, timeLabel, toDateKey, LOCALE } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useAiStatus, useConversationMessages, useConversations, useDeleteConversation } from "@/lib/queries/assistant";
import { qk } from "@/lib/queries/keys";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  "Plan my day",
  "What is due this week?",
  "Add a task: finish the essay by Friday, high priority",
  "How much did I spend on food this month?",
  "Make a study plan for my next exam",
  "Log 30 minutes of reading for today",
];

/** Which caches to refresh after the assistant used a tool that writes data. */
const TOOL_INVALIDATES: Record<string, readonly (readonly unknown[])[]> = {
  create_task: [qk.tasks, qk.taskLists],
  update_task: [qk.tasks],
  create_event: [qk.events],
  log_habit: [qk.habitLogs],
  create_note: [qk.notes],
  log_transaction: [qk.transactions],
  update_goal_progress: [qk.goals, qk.milestones],
  create_study_item: [qk.studyItems, qk.subjects],
  plan_study_session: [qk.studySessions, qk.subjects],
};

function errorText(error: Error | undefined) {
  if (!error) return null;
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Not JSON: a network or stream error.
  }
  if (/failed to fetch|network/i.test(error.message)) return "Could not reach the server. Check your connection.";
  return error.message || "Something went wrong.";
}

export function AssistantScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const status = useAiStatus();
  const conversationParam = params.get("c");
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const [startedHere, setStartedHere] = useState<ReadonlySet<string>>(() => new Set());
  const activeId = conversationParam ?? draftId;
  const needsHistory = Boolean(conversationParam) && !startedHere.has(activeId);
  const history = useConversationMessages(needsHistory ? activeId : null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const initialPrompt = params.get("q");

  const newChat = () => {
    const id = crypto.randomUUID();
    setDraftId(id);
    setHistoryOpen(false);
    router.replace("/assistant", { scroll: false });
  };

  let body: ReactNode;
  if (status.isPending) {
    body = <ChatSkeleton />;
  } else if (status.isError) {
    body = <div className="p-6"><ErrorState message={status.error.message} onRetry={() => status.refetch()} /></div>;
  } else if (!status.data.configured) {
    body = <NotConfigured reason={status.data.reason} />;
  } else if (needsHistory && history.isPending) {
    body = <ChatSkeleton />;
  } else if (needsHistory && history.isError) {
    body = <div className="p-6"><ErrorState message="This conversation could not be loaded." onRetry={() => history.refetch()} /></div>;
  } else {
    body = (
      <Chat
        key={activeId}
        id={activeId}
        initialMessages={needsHistory ? (history.data ?? []) : []}
        initialPrompt={!conversationParam ? initialPrompt : null}
        onStarted={() => {
          setStartedHere((s) => new Set(s).add(activeId));
          if (!conversationParam) router.replace(`/assistant?c=${activeId}`, { scroll: false });
        }}
      />
    );
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem-4rem)] w-full max-w-[1400px] lg:h-dvh">
      <aside className="hidden w-[272px] shrink-0 flex-col border-r border-line lg:flex">
        <ConversationList activeId={conversationParam} onNew={newChat} />
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:hidden">
          <Button variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}>
            <History /> Chats
          </Button>
          <Button variant="ghost" size="sm" onClick={newChat} className="ml-auto">
            <MessageSquarePlus /> New chat
          </Button>
        </div>
        {body}
      </section>
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        {historyOpen ? (
          <DialogContent title="Conversations" size="sm">
            <div className="-mx-5 -my-4">
              <ConversationList activeId={conversationParam} onNew={newChat} onPick={() => setHistoryOpen(false)} />
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[760px] space-y-4 px-5 py-10">
      <Skeleton className="ml-auto h-10 w-1/2 rounded-[16px]" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  );
}

function ConversationList({ activeId, onNew, onPick }: { activeId: string | null; onNew: () => void; onPick?: () => void }) {
  const today = useToday();
  const conversations = useConversations();
  const remove = useDeleteConversation();
  const confirm = useConfirm();
  const router = useRouter();
  return (
    <div className="flex h-full flex-col">
      <div className="px-3 pb-2 pt-5 lg:pt-8">
        <Button className="w-full justify-start" variant="secondary" onClick={onNew}>
          <MessageSquarePlus /> New chat
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {conversations.isPending ? (
          <div className="space-y-2 p-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        ) : (conversations.data ?? []).length === 0 ? (
          <p className="px-3 py-6 text-[13px] text-ink-3">Your conversations are saved here.</p>
        ) : (
          <ul className="space-y-0.5">
            {(conversations.data ?? []).map((c) => (
              <li key={c.id} className="group relative">
                <Link
                  href={`/assistant?c=${c.id}`}
                  onClick={onPick}
                  className={cn("block rounded-[10px] py-2 pl-3 pr-9 transition-colors", c.id === activeId ? "bg-surface-2 ring-1 ring-line" : "hover:bg-surface-2/60")}
                >
                  <span className="block truncate text-sm font-medium">{c.title}</span>
                  <span className="text-[12px] text-ink-3">{toDateKey(new Date(c.updated_at)) === today ? timeLabel(new Date(c.updated_at)) : shortDate(new Date(c.updated_at), today)}</span>
                </Link>
                <button
                  type="button"
                  aria-label={`Delete ${c.title}`}
                  onClick={async () => {
                    if (await confirm({ title: "Delete this conversation?", description: "The messages are removed. Anything the assistant created stays.", confirmLabel: "Delete", destructive: true })) {
                      remove.mutate(c.id);
                      if (c.id === activeId) router.replace("/assistant");
                    }
                  }}
                  className="absolute right-1.5 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-[8px] text-ink-3 opacity-100 hover:bg-surface-3 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function NotConfigured({ reason }: { reason: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="max-w-lg">
        <EmptyState
          icon={Sparkles}
          title="Connect an AI provider to use the assistant"
          description={reason}
          action={
            <pre className="w-full overflow-x-auto rounded-[12px] border border-line bg-surface-2 p-3 text-left text-[12.5px] leading-relaxed text-ink-2">
              {`# .env.local (or your host's environment settings)
ANTHROPIC_API_KEY=sk-ant-...
# optional: AI_MODEL=claude-sonnet-5-5`}
            </pre>
          }
        />
        <p className="text-center text-[13px] text-ink-3">Other providers (OpenAI, Google, any OpenAI-compatible API) are described in docs/SETUP.md. Restart the server after changing it.</p>
      </div>
    </div>
  );
}

function Chat({
  id,
  initialMessages,
  initialPrompt,
  onStarted,
}: {
  id: string;
  initialMessages: UIMessage[];
  initialPrompt: string | null;
  onStarted: () => void;
}) {
  const qc = useQueryClient();
  const name = useDisplayName();
  const [input, setInput] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [transport] = useState(
    () =>
      new DefaultChatTransport<UIMessage>({
        api: "/api/assistant",
        prepareSendMessagesRequest: ({ messages, id: chatId }) => ({
          body: { id: chatId, message: messages[messages.length - 1], timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        }),
      }),
  );
  const { messages, sendMessage, status, stop, error, regenerate, clearError } = useChat({
    id,
    messages: initialMessages,
    transport,
    onFinish: ({ message }) => {
      void qc.invalidateQueries({ queryKey: qk.conversations });
      for (const part of message.parts) {
        if (!isToolUIPart(part)) continue;
        for (const key of TOOL_INVALIDATES[getToolName(part)] ?? []) void qc.invalidateQueries({ queryKey: key });
      }
    },
  });
  const busy = status === "submitted" || status === "streaming";

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    clearError();
    if (messages.length === 0) onStarted();
    void sendMessage({ text: t });
    setInput("");
  };

  // ?q= from the dashboard sends right away.
  const sentInitial = useRef(false);
  useEffect(() => {
    if (initialPrompt && !sentInitial.current && messages.length === 0) {
      sentInitial.current = true;
      send(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 240;
    if (nearBottom || status === "submitted") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const errorMessage = errorText(error);

  return (
    <>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[760px] px-4 pb-6 pt-6 sm:px-6">
          {messages.length === 0 ? (
            <div className="pt-[8vh]">
              <div className="mb-6 inline-flex size-12 items-center justify-center rounded-[14px] bg-accent text-accent-ink">
                <Sparkles className="size-6" />
              </div>
              <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em]">What can I help with, {name}?</h1>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-2">
                I can see your tasks, calendar, habits, notes, study plan, spending and goals, and I can add things for you. I never delete anything.
              </p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} className="rounded-[14px] border border-line bg-surface px-4 py-3 text-left text-sm transition-colors hover:border-line-strong hover:bg-surface-2">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="space-y-6" aria-live="polite">
              {messages.map((m) => (
                <MessageView key={m.id} message={m} />
              ))}
              {status === "submitted" ? (
                <li className="flex items-center gap-2 text-sm text-ink-3">
                  <LoaderCircle className="size-4 animate-spin" /> Thinking
                </li>
              ) : null}
            </ol>
          )}
          {errorMessage ? (
            <div role="alert" className="mt-6 flex flex-wrap items-center gap-3 rounded-[14px] border border-danger/30 bg-danger/6 px-4 py-3 text-sm">
              <CircleAlert className="size-4 shrink-0 text-danger" />
              <span className="min-w-0 flex-1">{errorMessage}</span>
              <Button size="sm" variant="secondary" onClick={() => void regenerate()}>
                <RotateCcw /> Try again
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-t border-line bg-bg/80 px-4 py-3 backdrop-blur-xl sm:px-6"
      >
        <div className="mx-auto flex max-w-[760px] items-end gap-2 rounded-[18px] border border-line bg-surface p-2 shadow-soft focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
          <textarea
            ref={textarea}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder="Ask anything, or tell me what to add"
            aria-label="Message"
            className="max-h-[200px] min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-ink-3"
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" aria-label="Stop" onClick={() => void stop()} className="rounded-full">
              <Square fill="currentColor" />
            </Button>
          ) : (
            <Button type="submit" size="icon" aria-label="Send" disabled={!input.trim()} className="rounded-full">
              <ArrowUp />
            </Button>
          )}
        </div>
        <p className="mx-auto mt-1.5 max-w-[760px] text-center text-[11px] text-ink-3">The assistant can make mistakes. Check important dates and amounts.</p>
      </form>
    </>
  );
}

function MessageView({ message }: { message: UIMessage }) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return (
      <li className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-[18px] rounded-br-[6px] bg-accent/12 px-4 py-2.5 text-[15px] leading-relaxed">{text}</p>
      </li>
    );
  }
  return (
    <li className="space-y-2.5">
      {message.parts.map((part, i) => {
        if (part.type === "text") {
          return part.text ? (
            <div key={i} className="rich text-[15px]">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a: ({ href, children }) =>
                    href?.startsWith("/") ? (
                      <Link href={href}>{children}</Link>
                    ) : (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {children}
                      </a>
                    ),
                }}
              >
                {part.text}
              </ReactMarkdown>
            </div>
          ) : null;
        }
        if (isToolUIPart(part)) return <ToolChip key={i} name={getToolName(part)} state={part.state} output={part.state === "output-available" ? part.output : undefined} error={part.state === "output-error" ? part.errorText : undefined} />;
        return null;
      })}
    </li>
  );
}

type ToolInfo = { icon: typeof Check; running: string; done: (o: Record<string, unknown>) => ReactNode; write?: boolean };

const TOOLS: Record<string, ToolInfo> = {
  get_overview: { icon: Search, running: "Looking at your day", done: () => "Looked at your day" },
  list_tasks: { icon: Search, running: "Checking your tasks", done: () => "Checked your tasks" },
  list_events: { icon: Search, running: "Checking your calendar", done: () => "Checked your calendar" },
  list_habits: { icon: Search, running: "Checking your habits", done: () => "Checked your habits" },
  list_goals: { icon: Search, running: "Checking your goals", done: () => "Checked your goals" },
  list_study: { icon: Search, running: "Checking your study plan", done: () => "Checked your study plan" },
  search: { icon: Search, running: "Searching", done: () => "Searched your data" },
  read_note: { icon: NotebookPen, running: "Reading a note", done: (o) => `Read "${String(o.title ?? "note")}"` },
  spending_summary: { icon: Receipt, running: "Adding up your spending", done: () => "Added up your spending" },
  focus_stats: { icon: Timer, running: "Checking focus time", done: () => "Checked your focus time" },
  create_task: { icon: ListPlus, running: "Adding a task", done: (o) => <>Added task <strong>{String(o.title)}</strong>{o.due ? `, due ${dayLabel(o.due)}` : ""}</>, write: true },
  update_task: { icon: Check, running: "Updating a task", done: (o) => <>{o.done ? "Completed" : "Updated"} <strong>{String(o.title)}</strong></>, write: true },
  create_event: { icon: CalendarPlus, running: "Adding an event", done: (o) => <>Added <strong>{String(o.title)}</strong>, {String(o.when)}</>, write: true },
  log_habit: { icon: Flame, running: "Logging a habit", done: (o) => <>Logged <strong>{String(o.habit)}</strong>{o.target && Number(o.target) > 1 ? ` (${String(o.count)}/${String(o.target)})` : ""}</>, write: true },
  create_note: { icon: NotebookPen, running: "Writing a note", done: (o) => <>Created note <strong>{String(o.title || "Untitled")}</strong></>, write: true },
  log_transaction: { icon: Receipt, running: "Logging a transaction", done: (o) => <>Logged <strong>{String(o.amount)}</strong> in {String(o.category)}</>, write: true },
  update_goal_progress: { icon: Target, running: "Updating a goal", done: (o) => <>Updated goal <strong>{String(o.goal)}</strong></>, write: true },
  create_study_item: { icon: GraduationCap, running: "Adding a deadline", done: (o) => <>Added {String(o.kind)} <strong>{String(o.title)}</strong></>, write: true },
  plan_study_session: { icon: GraduationCap, running: "Planning a session", done: (o) => <>Planned {o.subject ? `${String(o.subject)} ` : ""}study, {String(o.when)}</>, write: true },
};

/** Tool results carry dates as YYYY-MM-DD; show them the way the rest of the app does. */
function dayLabel(value: unknown) {
  const s = String(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? fromDateKey(s).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" }) : s;
}

function ToolChip({ name, state, output, error }: { name: string; state: string; output?: unknown; error?: string }) {
  const info = TOOLS[name] ?? { icon: Sparkles, running: "Working", done: () => "Done" };
  const Icon = info.icon;
  const o = (output && typeof output === "object" ? output : {}) as Record<string, unknown>;
  const link = typeof o.link === "string" ? o.link : null;
  if (state === "output-error") {
    return (
      <div className="flex items-start gap-2 rounded-[12px] border border-danger/30 bg-danger/6 px-3 py-2 text-[13px]">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" />
        <span>Could not finish: {error ?? "unknown error"}</span>
      </div>
    );
  }
  if (state !== "output-available") {
    return (
      <div className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] text-ink-2">
        <LoaderCircle className="size-3.5 animate-spin" /> {info.running}
      </div>
    );
  }
  if (!info.write) {
    return (
      <div className="inline-flex items-center gap-2 text-[12px] text-ink-3">
        <Icon className="size-3.5" /> {info.done(o)}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5 rounded-[12px] border border-line bg-surface px-3 py-2 text-[13.5px]">
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-success/12 text-success">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">{info.done(o)}</span>
      {link ? (
        <Link href={link} className="shrink-0 text-[13px] font-medium text-accent hover:underline">
          Open
        </Link>
      ) : null}
    </div>
  );
}

export function useAssistantPrompt() {
  const router = useRouter();
  return useMemo(() => (prompt: string) => router.push(`/assistant?q=${encodeURIComponent(prompt)}`), [router]);
}
