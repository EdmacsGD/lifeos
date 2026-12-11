"use client";

import { addDays, addWeeks } from "date-fns";
import { BookOpen, CalendarClock, Check, ChevronLeft, ChevronRight, Clock, GraduationCap, Pencil, Play, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useSettings } from "@/components/app/session";
import { STUDY_KIND_LABEL } from "@/components/calendar/calendar-items";
import { RankedBars, StatTile } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { CheckButton } from "@/components/ui/check";
import { rowHover, stretchedButton } from "@/components/ui/row";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Badge, Skeleton } from "@/components/ui/misc";
import { Page, PageHeader, Section } from "@/components/ui/page";
import { ProgressRing } from "@/components/ui/progress";
import { Segmented } from "@/components/ui/segmented";
import type { StudyItem, StudyItemKind, StudySession, Subject } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { daysBetween, describeDue, durationLabel, fromDateKey, longDate, monthLabel, shortDate, startOfWeek, timeLabel, toDateKey, type DateKey, LOCALE } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useFocusSessions, useLogFocus } from "@/lib/queries/focus";
import { useSaveStudySession, useStudyItems, useStudySessions, useSubjects, useToggleStudyItem } from "@/lib/queries/study";
import { cn, plural } from "@/lib/utils";
import { useTimer } from "@/stores/timer";
import { SessionDialog, StudyItemDialog, SubjectDialog } from "./study-dialogs";

type Tab = "overview" | "deadlines" | "plan" | "subjects";

const KIND_FILTERS: { value: "all" | StudyItemKind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "exam", label: "Exams" },
  { value: "homework", label: "Homework" },
  { value: "assignment", label: "Assignments" },
  { value: "project", label: "Projects" },
];

export function StudyScreen() {
  const today = useToday();
  const { week_starts_on } = useSettings();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = (params.get("tab") as Tab) || "overview";
  const setTab = (t: Tab) => router.replace(`${pathname}?tab=${t}`, { scroll: false });

  const subjects = useSubjects();
  const items = useStudyItems();
  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart = addWeeks(startOfWeek(fromDateKey(today), week_starts_on), weekOffset);
  const weekEnd = addDays(weekStart, 7);
  const sessions = useStudySessions(weekStart.toISOString(), weekEnd.toISOString());
  const thisWeekStart = startOfWeek(fromDateKey(today), week_starts_on);
  const focus = useFocusSessions(thisWeekStart.toISOString(), addDays(thisWeekStart, 7).toISOString());

  const [itemDialog, setItemDialog] = useState<{ open: boolean; item: StudyItem | null; subjectId?: string | null }>({ open: false, item: null });
  const [sessionDialog, setSessionDialog] = useState<{ open: boolean; session: StudySession | null; date?: DateKey; subjectId?: string | null }>({ open: false, session: null });
  const [subjectDialog, setSubjectDialog] = useState<{ open: boolean; subject: Subject | null }>({ open: false, subject: null });

  // Deep link from search or the calendar: /study?item=id opens that item.
  const itemParam = params.get("item");
  const linkedItem = itemParam ? (items.data?.find((i) => i.id === itemParam) ?? null) : null;

  const subjectList = (subjects.data ?? []).filter((s) => !s.archived_at);
  const subjectById = useMemo(() => new Map((subjects.data ?? []).map((s) => [s.id, s])), [subjects.data]);
  const minutesBySubject = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of focus.data ?? []) if (f.subject_id) m.set(f.subject_id, (m.get(f.subject_id) ?? 0) + f.duration_seconds / 60);
    return m;
  }, [focus.data]);

  const loading = subjects.isPending || items.isPending;
  const failed = subjects.isError || items.isError;

  return (
    <Page>
      <PageHeader
        title="Study"
        description="Subjects, deadlines and the sessions you plan for them."
        actions={
          <>
            <Button variant="outline" onClick={() => setSessionDialog({ open: true, session: null, date: today })}>
              <Clock /> Plan session
            </Button>
            <Button onClick={() => setItemDialog({ open: true, item: null })}>
              <Plus /> Deadline
            </Button>
          </>
        }
      />
      <div className="no-scrollbar -mx-4 mb-5 overflow-x-auto px-4">
        <Segmented
          aria-label="Study sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "Overview" },
            { value: "deadlines", label: "Deadlines" },
            { value: "plan", label: "Week plan" },
            { value: "subjects", label: "Subjects" },
          ]}
        />
      </div>

      {failed ? (
        <ErrorState message="Your study data could not be loaded." onRetry={() => void Promise.all([subjects.refetch(), items.refetch()])} />
      ) : loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48 rounded-panel" />
          <Skeleton className="h-48 rounded-panel" />
        </div>
      ) : subjectList.length === 0 && (items.data ?? []).length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={GraduationCap}
            title="Set up your subjects"
            description="Add the subjects you study, then their homework, tests and exams. Plan study sessions and time them with Focus."
            action={
              <>
                <Button onClick={() => setSubjectDialog({ open: true, subject: null })}>
                  <Plus /> Add a subject
                </Button>
                <Button variant="secondary" onClick={() => setItemDialog({ open: true, item: null })}>
                  Add a deadline
                </Button>
              </>
            }
          />
        </div>
      ) : tab === "overview" ? (
        <Overview
          today={today}
          items={items.data ?? []}
          subjects={subjectList}
          subjectById={subjectById}
          minutesBySubject={minutesBySubject}
          sessions={weekOffset === 0 ? (sessions.data ?? []) : []}
          onOpenItem={(item) => setItemDialog({ open: true, item })}
          onOpenSession={(session) => setSessionDialog({ open: true, session })}
          onGoTo={setTab}
        />
      ) : tab === "deadlines" ? (
        <Deadlines today={today} items={items.data ?? []} subjectById={subjectById} onOpen={(item) => setItemDialog({ open: true, item })} />
      ) : tab === "plan" ? (
        <WeekPlan
          today={today}
          weekStart={weekStart}
          onMove={(d) => setWeekOffset((w) => (d === 0 ? 0 : w + d))}
          sessions={sessions.data ?? []}
          items={items.data ?? []}
          subjectById={subjectById}
          onAdd={(date) => setSessionDialog({ open: true, session: null, date })}
          onOpenSession={(session) => setSessionDialog({ open: true, session })}
          onOpenItem={(item) => setItemDialog({ open: true, item })}
        />
      ) : (
        <Subjects
          subjects={subjectList}
          items={items.data ?? []}
          minutesBySubject={minutesBySubject}
          onAdd={() => setSubjectDialog({ open: true, subject: null })}
          onEdit={(subject) => setSubjectDialog({ open: true, subject })}
          onAddItem={(subjectId) => setItemDialog({ open: true, item: null, subjectId })}
        />
      )}

      <StudyItemDialog
        open={itemDialog.open || Boolean(linkedItem)}
        item={itemDialog.open ? itemDialog.item : linkedItem}
        defaultSubjectId={itemDialog.subjectId}
        onOpenChange={(o) => {
          if (!o) {
            setItemDialog({ open: false, item: null });
            if (itemParam) router.replace(`${pathname}?tab=${tab}`, { scroll: false });
          }
        }}
      />
      <SessionDialog
        open={sessionDialog.open}
        session={sessionDialog.session}
        defaults={{ date: sessionDialog.date, subjectId: sessionDialog.subjectId }}
        onOpenChange={(o) => !o && setSessionDialog({ open: false, session: null })}
      />
      <SubjectDialog open={subjectDialog.open} subject={subjectDialog.subject} onOpenChange={(o) => !o && setSubjectDialog({ open: false, subject: null })} />
    </Page>
  );
}

function ItemRow({ item, subject, today, onOpen }: { item: StudyItem; subject?: Subject; today: DateKey; onOpen: () => void }) {
  const toggle = useToggleStudyItem();
  const due = describeDue(item.due_date, today);
  const done = item.status === "done";
  const days = item.due_date ? daysBetween(today, item.due_date) : null;
  return (
    <div style={colorStyle(subject?.color ?? "indigo")} className={cn("relative flex items-center gap-2.5 rounded-[12px] px-2 py-2", rowHover)}>
      <CheckButton checked={done} onToggle={() => toggle(item)} color="var(--c)" label={done ? `Mark ${item.title} as not done` : `Complete ${item.title}`} className="z-10" />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onOpen} className={cn(stretchedButton, "block w-full truncate text-sm font-medium after:rounded-[12px]", done && "text-ink-3 line-through")}>
          {item.title}
        </button>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[12px] text-ink-3">
          <span className={cn("font-medium", item.kind === "exam" && !done ? "text-danger" : "text-c")}>{STUDY_KIND_LABEL[item.kind]}</span>
          {subject ? <span>{subject.name}</span> : null}
          {item.status === "in_progress" ? <span>Working on it</span> : null}
          {item.grade ? <span className="font-medium text-ink-2">Grade {item.grade}</span> : null}
        </p>
      </div>
      {item.due_date && !done ? (
        <span className={cn("shrink-0 text-right text-[12px] font-medium tabular", due.tone === "overdue" ? "text-danger" : due.tone === "today" ? "text-success" : "text-ink-2")}>
          {due.label}
          {item.due_time ? <span className="block font-normal text-ink-3">{item.due_time.slice(0, 5)}</span> : days !== null && days > 1 && days < 60 ? <span className="block font-normal text-ink-3">in {days} days</span> : null}
        </span>
      ) : null}
    </div>
  );
}

function SessionCard({ session, subject, today, onEdit }: { session: StudySession; subject?: Subject; today: DateKey; onEdit?: () => void }) {
  const router = useRouter();
  const save = useSaveStudySession();
  const log = useLogFocus();
  const setLink = useTimer((s) => s.setLink);
  const start = new Date(session.starts_at);
  const done = Boolean(session.completed_at);
  const isPast = toDateKey(start) < today;

  const markDone = () => {
    save.mutate({ id: session.id, values: { completed_at: done ? null : new Date().toISOString() } });
    if (!done) {
      toast.success("Session marked done", {
        action: {
          label: `Log ${session.duration_minutes} min`,
          onClick: () =>
            log.mutate(
              { minutes: session.duration_minutes, subjectId: session.subject_id, note: session.title },
              { onSuccess: () => toast.success("Study time logged") },
            ),
        },
      });
    }
  };

  return (
    <div style={colorStyle(subject?.color ?? "indigo")} className={cn("relative rounded-[12px] border border-line bg-surface p-2.5", done && "opacity-65")}>
      {onEdit ? (
        <button type="button" aria-label="Edit session" onClick={onEdit} className="absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded-[7px] text-ink-3 hover:bg-surface-2 hover:text-ink">
          <Pencil className="size-3.5" />
        </button>
      ) : null}
      <div className="flex items-start gap-2">
        <span className="mt-1 h-8 w-1 shrink-0 rounded-full fill-c" />
        <div className="min-w-0 flex-1">
          <p className={cn("truncate pr-6 text-[13px] font-semibold", done && "line-through")}>{subject?.name ?? "Study"}</p>
          <p className="truncate text-[12px] text-ink-3">
            {timeLabel(start)}, {durationLabel(session.duration_minutes * 60)}
            {session.title ? `, ${session.title}` : ""}
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {!done && !isPast ? (
          <Button
            size="sm"
            variant="secondary"
            className="h-7 min-w-fit flex-1 px-2 text-[12px]"
            onClick={() => {
              setLink({ taskId: null, subjectId: session.subject_id, label: subject?.name ?? session.title ?? "Study" });
              router.push("/focus?start=1");
            }}
          >
            <Play /> Start
          </Button>
        ) : null}
        <Button size="sm" variant={done ? "ghost" : "secondary"} className="h-7 min-w-fit flex-1 px-2 text-[12px]" onClick={markDone}>
          <Check /> {done ? "Undo" : "Done"}
        </Button>
      </div>
    </div>
  );
}

function Overview({
  today,
  items,
  subjects,
  subjectById,
  minutesBySubject,
  sessions,
  onOpenItem,
  onOpenSession,
  onGoTo,
}: {
  today: DateKey;
  items: StudyItem[];
  subjects: Subject[];
  subjectById: Map<string, Subject>;
  minutesBySubject: Map<string, number>;
  sessions: StudySession[];
  onOpenItem: (i: StudyItem) => void;
  onOpenSession: (s: StudySession) => void;
  onGoTo: (t: Tab) => void;
}) {
  const open = items.filter((i) => i.status !== "done");
  const upcoming = [...open].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")).slice(0, 6);
  const exams = open.filter((i) => i.kind === "exam" && i.due_date && daysBetween(today, i.due_date) >= 0 && daysBetween(today, i.due_date) <= 14);
  const studied = [...minutesBySubject.values()].reduce((a, b) => a + b, 0);
  const goalTotal = subjects.reduce((n, s) => n + s.weekly_goal_minutes, 0);
  const todaySessions = sessions.filter((s) => toDateKey(new Date(s.starts_at)) === today);
  const doneSessions = sessions.filter((s) => s.completed_at).length;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-3">
          <StatTile label="Studied this week" value={durationLabel(studied * 60)} detail={goalTotal ? `Goal ${durationLabel(goalTotal * 60)}` : "Linked focus time"} />
          <StatTile label="Sessions done" value={`${doneSessions}/${sessions.length}`} detail="Planned this week" />
          <StatTile label="Exams soon" value={exams.length} detail="Next 14 days" />
        </div>
        <Section title="Coming up" action={<Button variant="ghost" size="sm" onClick={() => onGoTo("deadlines")}>All deadlines</Button>}>
          {upcoming.length === 0 ? (
            <p className="text-sm text-ink-2">No open deadlines. Add homework or an exam to see it here.</p>
          ) : (
            <div className="-mx-2">
              {upcoming.map((i) => (
                <ItemRow key={i.id} item={i} subject={i.subject_id ? subjectById.get(i.subject_id) : undefined} today={today} onOpen={() => onOpenItem(i)} />
              ))}
            </div>
          )}
        </Section>
      </div>
      <div className="space-y-5">
        <Section title="Today's plan" action={<Button variant="ghost" size="sm" onClick={() => onGoTo("plan")}>Week plan</Button>}>
          {todaySessions.length === 0 ? (
            <p className="text-sm text-ink-2">No study sessions planned for today.</p>
          ) : (
            <div className="space-y-2">
              {todaySessions.map((s) => (
                <SessionCard key={s.id} session={s} subject={s.subject_id ? subjectById.get(s.subject_id) : undefined} today={today} onEdit={() => onOpenSession(s)} />
              ))}
            </div>
          )}
        </Section>
        {subjects.length > 0 ? (
          <Section title="This week by subject">
            <RankedBars
              title="Minutes studied per subject this week"
              formatValue={(v) => durationLabel(v * 60)}
              data={subjects.map((s) => ({
                key: s.id,
                text: s.name,
                label: s.name,
                icon: <span style={colorStyle(s.color)} className="size-2.5 rounded-full fill-c" />,
                value: Math.round(minutesBySubject.get(s.id) ?? 0),
                limit: s.weekly_goal_minutes || null,
              }))}
            />
          </Section>
        ) : null}
      </div>
    </div>
  );
}

function Deadlines({ today, items, subjectById, onOpen }: { today: DateKey; items: StudyItem[]; subjectById: Map<string, Subject>; onOpen: (i: StudyItem) => void }) {
  const [kind, setKind] = useState<"all" | StudyItemKind>("all");
  const [showDone, setShowDone] = useState(false);
  const filtered = items.filter((i) => (kind === "all" || i.kind === kind) && (showDone || i.status !== "done"));
  const groups = new Map<string, { label: string; tone?: "danger"; items: StudyItem[] }>();
  const push = (key: string, label: string, item: StudyItem, tone?: "danger") => {
    if (!groups.has(key)) groups.set(key, { label, tone, items: [] });
    groups.get(key)!.items.push(item);
  };
  for (const i of [...filtered].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))) {
    if (i.status === "done") push("9-done", "Done", i);
    else if (!i.due_date) push("8-none", "No due date", i);
    else {
      const d = daysBetween(today, i.due_date);
      if (d < 0) push("0-overdue", "Overdue", i, "danger");
      else if (d < 7) push("1-week", "Next 7 days", i);
      else if (d < 14) push("2-next", "The week after", i);
      else push("3-later", "Later", i);
    }
  }
  const sorted = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4">
          <Segmented size="sm" aria-label="Type" value={kind} onChange={setKind} options={KIND_FILTERS} />
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Show done
        </label>
      </div>
      {sorted.length === 0 ? (
        <EmptyState icon={CalendarClock} title="Nothing here" description={kind === "all" ? "Add homework, tests and exams with the Deadline button." : "No deadlines of this type."} />
      ) : (
        <div className="space-y-6">
          {sorted.map(([key, g]) => (
            <section key={key}>
              <h2 className={cn("mb-1 px-2 text-[13px] font-semibold", g.tone === "danger" ? "text-danger" : "text-ink-2")}>
                {g.label} <span className="font-normal text-ink-3">{g.items.length}</span>
              </h2>
              <div className="panel px-2 py-1">
                {g.items.map((i) => (
                  <ItemRow key={i.id} item={i} subject={i.subject_id ? subjectById.get(i.subject_id) : undefined} today={today} onOpen={() => onOpen(i)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function WeekPlan({
  today,
  weekStart,
  onMove,
  sessions,
  items,
  subjectById,
  onAdd,
  onOpenSession,
  onOpenItem,
}: {
  today: DateKey;
  weekStart: Date;
  onMove: (d: -1 | 0 | 1) => void;
  sessions: StudySession[];
  items: StudyItem[];
  subjectById: Map<string, Subject>;
  onAdd: (date: DateKey) => void;
  onOpenSession: (s: StudySession) => void;
  onOpenItem: (i: StudyItem) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => toDateKey(addDays(weekStart, i)));
  const planned = sessions.reduce((n, s) => n + s.duration_minutes, 0);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-[15px] font-semibold">
          {monthLabel(weekStart)} <span className="font-normal text-ink-3">{durationLabel(planned * 60)} planned</span>
        </h2>
        <Button variant="outline" size="icon-sm" aria-label="Previous week" onClick={() => onMove(-1)}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="sm" onClick={() => onMove(0)}>
          This week
        </Button>
        <Button variant="outline" size="icon-sm" aria-label="Next week" onClick={() => onMove(1)}>
          <ChevronRight />
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-7">
        {days.map((d) => {
          const daySessions = sessions.filter((s) => toDateKey(new Date(s.starts_at)) === d).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          const dueItems = items.filter((i) => i.due_date === d && i.status !== "done");
          const isToday = d === today;
          return (
            <div key={d} className={cn("flex min-h-32 flex-col rounded-[14px] border p-2", isToday ? "border-accent/50 bg-accent/5" : "border-line bg-surface")}>
              <div className="mb-2 flex items-center justify-between px-1">
                <span className={cn("text-[12px] font-semibold", isToday ? "text-accent" : "text-ink-2")}>
                  <span className="md:hidden">{longDate(fromDateKey(d))}</span>
                  <span className="hidden md:inline">
                    {fromDateKey(d).toLocaleDateString(LOCALE, { weekday: "short" })} {fromDateKey(d).getDate()}
                  </span>
                </span>
                <button type="button" aria-label={`Plan a session on ${longDate(fromDateKey(d))}`} onClick={() => onAdd(d)} className="inline-flex size-6 items-center justify-center rounded-[7px] text-ink-3 hover:bg-surface-2 hover:text-ink">
                  <Plus className="size-4" />
                </button>
              </div>
              <div className="space-y-1.5">
                {dueItems.map((i) => {
                  const subject = i.subject_id ? subjectById.get(i.subject_id) : undefined;
                  return (
                    <button key={i.id} type="button" onClick={() => onOpenItem(i)} style={colorStyle(subject?.color ?? "indigo")} className="w-full truncate rounded-[8px] px-2 py-1 text-left text-[12px] font-medium tint">
                      {STUDY_KIND_LABEL[i.kind]}: {i.title}
                    </button>
                  );
                })}
                {daySessions.map((s) => (
                  <SessionCard key={s.id} session={s} subject={s.subject_id ? subjectById.get(s.subject_id) : undefined} today={today} onEdit={() => onOpenSession(s)} />
                ))}
                {dueItems.length === 0 && daySessions.length === 0 ? <p className="px-1 text-[12px] text-ink-3">Free</p> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Subjects({
  subjects,
  items,
  minutesBySubject,
  onAdd,
  onEdit,
  onAddItem,
}: {
  subjects: Subject[];
  items: StudyItem[];
  minutesBySubject: Map<string, number>;
  onAdd: () => void;
  onEdit: (s: Subject) => void;
  onAddItem: (subjectId: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {subjects.map((s) => {
        const minutes = Math.round(minutesBySubject.get(s.id) ?? 0);
        const open = items.filter((i) => i.subject_id === s.id && i.status !== "done");
        const nextExam = open.filter((i) => i.kind === "exam" && i.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!))[0];
        return (
          <div key={s.id} style={colorStyle(s.color)} className="panel relative overflow-hidden p-4">
            <span className="absolute inset-x-0 top-0 h-1 fill-c" aria-hidden />
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-display text-[18px] font-semibold">{s.name}</h3>
                <p className="mt-0.5 text-[13px] text-ink-3">{plural(open.length, "open item")}</p>
              </div>
              <ProgressRing value={s.weekly_goal_minutes ? minutes / s.weekly_goal_minutes : 0} size={48} stroke={5} color="var(--c)" aria-label={`${s.name} weekly goal`}>
                <BookOpen className="size-4 text-c" />
              </ProgressRing>
            </div>
            <p className="mt-3 text-sm">
              <span className="font-semibold tabular">{durationLabel(minutes * 60)}</span>
              <span className="text-ink-3"> this week{s.weekly_goal_minutes ? ` of ${durationLabel(s.weekly_goal_minutes * 60)}` : ""}</span>
            </p>
            {nextExam ? (
              <Badge color="red" className="mt-2">
                Exam {shortDate(fromDateKey(nextExam.due_date!))}
              </Badge>
            ) : null}
            <div className="mt-4 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => onAddItem(s.id)}>
                <Plus /> Deadline
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onEdit(s)}>
                <Pencil /> Edit
              </Button>
            </div>
          </div>
        );
      })}
      <button type="button" onClick={onAdd} className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-panel border border-dashed border-line-strong text-sm font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink">
        <Plus className="size-5" /> Add subject
      </button>
    </div>
  );
}
