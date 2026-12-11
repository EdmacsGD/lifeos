"use client";

import { useQueryClient } from "@tanstack/react-query";
import { addDays } from "date-fns";
import { Bell, BellOff, Flame, Link2, Pause, Play, Plus, RotateCcw, Settings2, SkipForward, Square, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { motion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useSettings, useUpdateSettings } from "@/components/app/session";
import { BarChart, StatTile } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { Page, PageHeader, Section } from "@/components/ui/page";
import { ProgressRing } from "@/components/ui/progress";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { FocusSession } from "@/lib/database.types";
import { durationLabel, fromDateKey, shortDate, timeLabel, toDateKey, LOCALE } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { useDeleteFocusSession, useFocusSessions, useLogFocus } from "@/lib/queries/focus";
import { useSubjects } from "@/lib/queries/study";
import { useActiveTasks } from "@/lib/queries/tasks";
import { unlockAudio } from "@/lib/sound";
import { cn } from "@/lib/utils";
import { remainingMs, timerStatus, useTimer, type TimerMode } from "@/stores/timer";
import { endPhase, formatClock } from "./timer-engine";

const MODE_LABEL: Record<TimerMode, string> = { focus: "Focus", short: "Short break", long: "Long break" };

/** Fixed-width digits so the clock does not wobble as numbers change. */
function Clock({ ms }: { ms: number }) {
  const text = formatClock(ms);
  return (
    <span className="font-display text-[64px] font-semibold leading-none tracking-[-0.03em] sm:text-[84px]" aria-hidden>
      {text.split("").map((ch, i) => (
        <span key={i} className={cn("inline-block text-center", ch === ":" ? "w-[0.32em] -translate-y-[0.06em]" : "w-[0.62em]")}>
          {ch}
        </span>
      ))}
    </span>
  );
}

export function FocusScreen() {
  const settings = useSettings();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const timer = useTimer();
  const status = timerStatus(timer);
  const [, tick] = useState(0);

  useEffect(() => {
    if (status !== "running") return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [status]);

  // /focus?start=1 starts a focus session right away (from the palette or a task).
  useEffect(() => {
    if (params.get("start") !== "1") return;
    const s = useTimer.getState();
    if (timerStatus(s) === "idle") {
      if (s.mode !== "focus") s.setMode("focus", settings);
      useTimer.getState().start();
    }
    router.replace(pathname, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const left = remainingMs(timer);
  const progress = timer.phaseMs ? 1 - left / timer.phaseMs : 0;
  const isFocus = timer.mode === "focus";
  const cyclePos = (timer.cycleCount % settings.long_break_every) + (isFocus ? 1 : 0);

  const changeMode = async (mode: TimerMode) => {
    if (mode === timer.mode) return;
    if (status !== "idle" && !(await confirm({ title: "Switch and reset the timer?", description: "The current session's time is not logged.", confirmLabel: "Switch" }))) return;
    timer.setMode(mode, settings);
  };

  const startPause = () => {
    unlockAudio();
    if (status === "running") timer.pause();
    else timer.start();
  };

  const reset = async () => {
    if (status === "idle") return;
    const elapsed = timer.phaseMs - left;
    if (elapsed > 60_000 && isFocus && !(await confirm({ title: "Reset without logging?", description: `${durationLabel(elapsed / 1000)} of focus will not be saved. Use Finish to log it.`, confirmLabel: "Reset" }))) return;
    timer.reset();
  };

  const finish = () => void endPhase(qc, settings, { endedAt: Date.now(), early: true });

  return (
    <Page>
      <PageHeader title="Focus" description="Work in focused blocks with short breaks. Finished sessions are logged automatically." actions={<TimerSettings />} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="panel flex flex-col items-center px-4 pb-6 pt-5 sm:px-8">
          <Segmented
            aria-label="Timer mode"
            value={timer.mode}
            onChange={changeMode}
            options={(["focus", "short", "long"] as TimerMode[]).map((m) => ({ value: m, label: MODE_LABEL[m] }))}
          />
          <div className="relative my-7">
            <ProgressRing
              value={progress}
              size={272}
              stroke={10}
              color={isFocus ? "var(--accent)" : "var(--success)"}
              aria-label={`${MODE_LABEL[timer.mode]}, ${formatClock(left)} left`}
            >
              <div className="flex flex-col items-center">
                <Clock ms={left} />
                <span className="mt-2 text-sm text-ink-3" aria-live="polite">
                  {status === "paused" ? "Paused" : isFocus ? `Session ${cyclePos} of ${settings.long_break_every}` : MODE_LABEL[timer.mode]}
                </span>
              </div>
            </ProgressRing>
            {status === "running" ? (
              <motion.span
                aria-hidden
                className="absolute inset-0 rounded-full"
                animate={{ boxShadow: ["0 0 0 0 color-mix(in oklab, var(--accent) 0%, transparent)", "0 0 0 14px color-mix(in oklab, var(--accent) 7%, transparent)", "0 0 0 0 color-mix(in oklab, var(--accent) 0%, transparent)"] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
              />
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <Button variant="outline" size="icon" aria-label="Reset" onClick={reset} disabled={status === "idle"}>
              <RotateCcw />
            </Button>
            <Button size="lg" onClick={startPause} className="h-14 min-w-36 rounded-full px-8 text-base">
              {status === "running" ? (
                <>
                  <Pause fill="currentColor" /> Pause
                </>
              ) : (
                <>
                  <Play fill="currentColor" /> {status === "paused" ? "Resume" : "Start"}
                </>
              )}
            </Button>
            {isFocus ? (
              <Button variant="outline" size="icon" aria-label="Finish and log" onClick={finish} disabled={status === "idle"}>
                <Square />
              </Button>
            ) : (
              <Button variant="outline" size="icon" aria-label="Skip break" onClick={() => timer.skipBreak(settings)}>
                <SkipForward />
              </Button>
            )}
          </div>
          <p className="mt-3 text-[12px] text-ink-3">{isFocus ? "The square button ends the session early and logs the time." : "Skip the break to start focusing again."}</p>

          <LinkPicker />
        </section>

        <FocusStats />
      </div>
    </Page>
  );
}

function LinkPicker() {
  const link = useTimer((s) => s.link);
  const setLink = useTimer((s) => s.setLink);
  const tasks = (useActiveTasks().data ?? []).filter((t) => !t.completed_at && !t.parent_id);
  const subjects = (useSubjects().data ?? []).filter((s) => !s.archived_at);
  const value = link.taskId ? `task:${link.taskId}` : link.subjectId ? `subject:${link.subjectId}` : "__none";
  const options = [
    { value: "__none", label: "Nothing in particular" },
    ...subjects.map((s) => ({ value: `subject:${s.id}`, label: `Study: ${s.name}` })),
    ...tasks.slice(0, 60).map((t) => ({ value: `task:${t.id}`, label: t.title })),
  ];
  return (
    <div className="mt-6 w-full max-w-sm">
      <label className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-ink-2">
        <Link2 className="size-4" /> Working on
      </label>
      <div className="flex gap-2">
        <Select
          aria-label="Working on"
          value={value}
          onValueChange={(v) => {
            if (v === "__none") return setLink({ taskId: null, subjectId: null, label: null });
            const [kind, id] = v.split(":");
            if (kind === "task") setLink({ taskId: id, subjectId: null, label: tasks.find((t) => t.id === id)?.title ?? null });
            else setLink({ taskId: null, subjectId: id, label: subjects.find((s) => s.id === id)?.name ?? null });
          }}
          options={options}
        />
        {value !== "__none" ? (
          <Button variant="ghost" size="icon" aria-label="Clear" onClick={() => setLink({ taskId: null, subjectId: null, label: null })}>
            <X />
          </Button>
        ) : null}
      </div>
      <p className="mt-1.5 text-[12px] text-ink-3">Study time per subject is counted from sessions linked here.</p>
    </div>
  );
}

function TimerSettings() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const soundOn = useTimer((s) => s.soundOn);
  const notifyOn = useTimer((s) => s.notifyOn);
  const setSound = useTimer((s) => s.setSound);
  const setNotify = useTimer((s) => s.setNotify);

  const minutesField = (key: "focus_minutes" | "short_break_minutes" | "long_break_minutes", label: string, max: number) => (
    <Field label={label}>
      <Input
        type="number"
        min={1}
        max={max}
        defaultValue={settings[key]}
        onBlur={(e) => {
          const v = Math.round(Number(e.target.value));
          if (Number.isFinite(v) && v >= 1 && v <= max && v !== settings[key]) update.mutate({ [key]: v });
          else e.target.value = String(settings[key]);
        }}
      />
    </Field>
  );

  const toggleNotify = async (on: boolean) => {
    if (!on) return setNotify(false);
    if (typeof Notification === "undefined") return toast.error("This browser does not support notifications.");
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission === "granted") setNotify(true);
    else toast.error("Notifications are blocked for this site. Allow them in the browser's site settings.");
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Settings2 /> Timer settings
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4">
        <div className="grid grid-cols-3 gap-2">
          {minutesField("focus_minutes", "Focus", 180)}
          {minutesField("short_break_minutes", "Short", 60)}
          {minutesField("long_break_minutes", "Long", 90)}
        </div>
        <Field label="Long break after" className="mt-3">
          <Select
            aria-label="Long break after"
            value={String(settings.long_break_every)}
            onValueChange={(v) => update.mutate({ long_break_every: Number(v) })}
            options={[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n} focus sessions` }))}
          />
        </Field>
        <div className="mt-4 space-y-3 text-sm">
          <label className="flex items-center justify-between gap-3">
            Start breaks automatically
            <Switch checked={settings.auto_start_breaks} onCheckedChange={(v) => update.mutate({ auto_start_breaks: v })} />
          </label>
          <label className="flex items-center justify-between gap-3">
            Start focus after breaks
            <Switch checked={settings.auto_start_focus} onCheckedChange={(v) => update.mutate({ auto_start_focus: v })} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">{soundOn ? <Volume2 className="size-4 text-ink-3" /> : <VolumeX className="size-4 text-ink-3" />} Sound</span>
            <Switch checked={soundOn} onCheckedChange={setSound} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">{notifyOn ? <Bell className="size-4 text-ink-3" /> : <BellOff className="size-4 text-ink-3" />} Notify when hidden</span>
            <Switch checked={notifyOn} onCheckedChange={toggleNotify} />
          </label>
        </div>
        <Field label="Daily focus goal (minutes)" className="mt-4">
          <Input
            type="number"
            min={0}
            max={1440}
            defaultValue={settings.daily_focus_goal_minutes}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value));
              if (Number.isFinite(v) && v >= 0 && v <= 1440 && v !== settings.daily_focus_goal_minutes) update.mutate({ daily_focus_goal_minutes: v });
            }}
          />
        </Field>
      </PopoverContent>
    </Popover>
  );
}

function FocusStats() {
  const today = useToday();
  const { daily_focus_goal_minutes } = useSettings();
  const confirm = useConfirm();
  const remove = useDeleteFocusSession();
  const [logging, setLogging] = useState(false);
  const todayStart = fromDateKey(today);
  const from = addDays(todayStart, -27);
  const sessions = useFocusSessions(from.toISOString(), addDays(todayStart, 1).toISOString());
  const subjects = useSubjects().data ?? [];
  const tasks = useActiveTasks().data ?? [];

  const { byDay, todaySeconds, todayCount, streak } = useMemo(() => {
    const map = new Map<string, number>();
    let count = 0;
    for (const s of sessions.data ?? []) {
      const key = toDateKey(new Date(s.started_at));
      map.set(key, (map.get(key) ?? 0) + s.duration_seconds);
      if (key === today) count++;
    }
    let st = 0;
    for (let i = 0; i < 28; i++) {
      const key = toDateKey(addDays(todayStart, -i));
      if ((map.get(key) ?? 0) > 0) st++;
      else if (i > 0) break;
    }
    return { byDay: map, todaySeconds: map.get(today) ?? 0, todayCount: count, streak: st };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions.data, today]);

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(todayStart, i - 6);
    const key = toDateKey(d);
    return { key, label: d.toLocaleDateString(LOCALE, { weekday: "narrow" }), value: Math.round((byDay.get(key) ?? 0) / 60), highlight: key === today };
  });
  const weekTotal = week.reduce((n, d) => n + d.value, 0);
  const goalPct = daily_focus_goal_minutes ? todaySeconds / 60 / daily_focus_goal_minutes : 0;
  const recent = (sessions.data ?? []).slice(0, 8);

  const describe = (s: FocusSession) =>
    (s.subject_id && subjects.find((x) => x.id === s.subject_id)?.name) ||
    (s.task_id && tasks.find((x) => x.id === s.task_id)?.title) ||
    (s.note || (s.source === "manual" ? "Logged by hand" : "Focus"));

  return (
    <div className="space-y-5">
      <Section title="Today">
        <div className="flex items-center gap-4">
          <ProgressRing value={goalPct} size={84} stroke={8} aria-label="Daily focus goal">
            <span className="text-[13px] font-semibold tabular">{Math.min(999, Math.round(goalPct * 100))}%</span>
          </ProgressRing>
          <div className="grid flex-1 grid-cols-2 gap-2">
            <StatTile label="Focused" value={durationLabel(todaySeconds)} detail={daily_focus_goal_minutes ? `Goal ${durationLabel(daily_focus_goal_minutes * 60)}` : undefined} />
            <StatTile label="Streak" value={<span className="inline-flex items-center gap-1">{streak}<Flame className="size-5 text-[var(--c-orange)]" /></span>} detail={`${todayCount} session${todayCount === 1 ? "" : "s"} today`} />
          </div>
        </div>
      </Section>
      <Section title="Last 7 days" action={<span className="text-[13px] tabular text-ink-3">{durationLabel(weekTotal * 60)} total</span>}>
        <BarChart
          title="Focus minutes per day, last 7 days"
          data={week}
          formatValue={(v) => `${v} min`}
          reference={daily_focus_goal_minutes ? { value: daily_focus_goal_minutes, label: "Goal" } : undefined}
          emptyLabel="No focus sessions this week yet"
        />
      </Section>
      <Section
        title="Recent sessions"
        action={
          <Button variant="ghost" size="sm" onClick={() => setLogging(true)}>
            <Plus /> Log time
          </Button>
        }
      >
        {recent.length === 0 ? (
          <p className="text-sm text-ink-2">Finished sessions appear here. Studied without the timer? Use Log time.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((s) => (
              <li key={s.id} className="group flex items-center gap-3 py-2.5 text-sm">
                <span className="w-16 shrink-0 font-semibold tabular">{durationLabel(s.duration_seconds)}</span>
                <span className="min-w-0 flex-1 truncate text-ink-2">{describe(s)}</span>
                <span className="shrink-0 text-[12px] text-ink-3">
                  {toDateKey(new Date(s.started_at)) === today ? timeLabel(new Date(s.started_at)) : shortDate(new Date(s.started_at), today)}
                </span>
                <button
                  type="button"
                  aria-label="Delete session"
                  onClick={async () => {
                    if (await confirm({ title: "Delete this session?", description: "Its time is removed from your stats.", confirmLabel: "Delete", destructive: true })) remove.mutate(s.id);
                  }}
                  className="inline-flex size-7 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-2 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <LogTimeDialog open={logging} onOpenChange={setLogging} />
    </div>
  );
}

export function LogTimeDialog({ open, onOpenChange, subjectId }: { open: boolean; onOpenChange: (o: boolean) => void; subjectId?: string | null }) {
  const log = useLogFocus();
  const subjects = (useSubjects().data ?? []).filter((s) => !s.archived_at);
  const [minutes, setMinutes] = useState("30");
  const [subject, setSubject] = useState<string>(subjectId ?? "__none");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const m = Number(minutes);
    if (!Number.isFinite(m) || m < 1 || m > 1440) return setError("Enter between 1 and 1440 minutes.");
    log.mutate(
      { minutes: m, subjectId: subject === "__none" ? null : subject, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(`${durationLabel(m * 60)} logged`);
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogContent
          title="Log focus time"
          description="For time you spent without the timer. It ends now and counts toward today."
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" form="log-form" loading={log.isPending}>
                Log time
              </Button>
            </>
          }
        >
          <form id="log-form" onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Minutes" error={error}>
              <Input type="number" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} autoFocus />
            </Field>
            {subjects.length > 0 ? (
              <Field label="Subject">
                <Select aria-label="Subject" value={subject} onValueChange={setSubject} options={[{ value: "__none", label: "No subject" }, ...subjects.map((s) => ({ value: s.id, label: s.name }))]} />
              </Field>
            ) : null}
            <Field label="Note">
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Revised chapter 4" />
            </Field>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
