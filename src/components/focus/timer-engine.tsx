"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";
import { useSettings } from "@/components/app/session";
import type { UserSettings } from "@/lib/database.types";
import { durationLabel } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";
import { qk } from "@/lib/queries/keys";
import { playChime } from "@/lib/sound";
import { getSupabase } from "@/lib/supabase/client";
import { remainingMs, timerStatus, useTimer, type CompletedPhase } from "@/stores/timer";

const PENDING_KEY = "lifeos-focus-pending";
const DONE_KEY = "lifeos-timer-done";
const TITLE_PREFIX = /^\(\d+:\d{2}\) /;

type PendingLog = {
  id: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  task_id: string | null;
  subject_id: string | null;
};

export function formatClock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function readPending(): PendingLog[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]") as PendingLog[];
  } catch {
    return [];
  }
}

function writePending(list: PendingLog[]) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the session is lost only if the insert also fails.
  }
}

/** Inserts finished focus sessions. Failed inserts wait in localStorage and retry later. */
async function flushPending(qc: QueryClient) {
  const pending = readPending();
  if (pending.length === 0) return;
  const remaining: PendingLog[] = [];
  for (const log of pending) {
    const { error } = await getSupabase().from("focus_sessions").insert({ ...log, source: "timer" });
    // 23505: another tab already saved this run. 23503: the linked task was deleted.
    if (error && error.code === "23503") {
      await getSupabase().from("focus_sessions").insert({ ...log, task_id: null, subject_id: null, source: "timer" });
    } else if (error && error.code !== "23505") {
      remaining.push(log);
    }
  }
  writePending(remaining);
  if (remaining.length < pending.length) {
    await qc.invalidateQueries({ queryKey: qk.focus });
  }
  if (remaining.length > 0) {
    toast.error("A focus session could not be saved yet. It will retry when you are back online.");
  }
}

/** Only one open tab announces a finished phase. */
function claim(id: string) {
  try {
    if (localStorage.getItem(DONE_KEY) === id) return false;
    localStorage.setItem(DONE_KEY, id);
  } catch {
    // Without storage every tab announces; the database still saves the run once.
  }
  return true;
}

function announce(done: CompletedPhase, settings: UserSettings, soundOn: boolean, notifyOn: boolean) {
  const wasFocus = done.mode === "focus";
  const next = useTimer.getState().mode;
  const nextLabel = next === "focus" ? `${settings.focus_minutes} minute focus` : `${next === "long" ? settings.long_break_minutes : settings.short_break_minutes} minute break`;
  const title = wasFocus ? "Focus session complete" : "Break is over";
  const body = wasFocus ? `${durationLabel(done.focusedMs / 1000)} logged. Next: ${nextLabel}.` : `Next: ${nextLabel}.`;
  if (soundOn) playChime(wasFocus ? "focus-done" : "break-done");
  toast.success(title, { description: body });
  if (notifyOn && typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
    try {
      new Notification(title, { body, icon: "/icon.svg", tag: "lifeos-timer" });
    } catch {
      // Some mobile browsers only allow notifications from a service worker.
    }
  }
}

/** Ends the current phase, logs focus time and announces it. Shared by the engine and the Finish button. */
export async function endPhase(qc: QueryClient, settings: UserSettings, opts: { endedAt: number; early?: boolean }) {
  const state = useTimer.getState();
  const done = state.completePhase(settings, opts);
  const id = done.runId ?? `break-${done.startedAt}`;
  if (!claim(id)) return done;

  if (done.mode === "focus" && done.runId && done.focusedMs >= 60_000) {
    const pending = readPending();
    pending.push({
      id: done.runId,
      started_at: new Date(done.startedAt).toISOString(),
      ended_at: new Date(done.endedAt).toISOString(),
      duration_seconds: Math.round(done.focusedMs / 1000),
      task_id: done.link.taskId,
      subject_id: done.link.subjectId,
    });
    writePending(pending);
    void flushPending(qc).catch((e) => toast.error(errorMessage(e)));
  } else if (done.mode === "focus" && opts.early) {
    toast.message("Less than a minute, so nothing was logged.");
  }
  announce(done, settings, state.soundOn, state.notifyOn);
  return done;
}

/** Mounted once in the app shell: keeps time, updates the tab title, logs finished sessions. */
export function TimerEngine() {
  const settings = useSettings();
  const qc = useQueryClient();

  useEffect(() => {
    void useTimer.persist.rehydrate();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "lifeos-timer") void useTimer.persist.rehydrate();
    };
    const onOnline = () => void flushPending(qc);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onOnline);
    void flushPending(qc);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onOnline);
    };
  }, [qc]);

  useEffect(() => {
    useTimer.getState().syncSettings(settings);
  }, [settings]);

  useEffect(() => {
    let busy = false;
    const tick = () => {
      const s = useTimer.getState();
      const base = document.title.replace(TITLE_PREFIX, "");
      if (timerStatus(s) !== "running") {
        if (document.title !== base) document.title = base;
        return;
      }
      const left = remainingMs(s);
      const label = `(${formatClock(left)}) `;
      if (!document.title.startsWith(label)) document.title = label + base;
      if (left <= 0 && !busy) {
        busy = true;
        const endedAt = s.segmentStart! + (s.phaseMs - s.elapsedMs);
        void endPhase(qc, settings, { endedAt }).finally(() => {
          busy = false;
        });
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [qc, settings]);

  return null;
}
