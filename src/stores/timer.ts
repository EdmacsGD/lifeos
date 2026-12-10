"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { UserSettings } from "@/lib/database.types";

export type TimerMode = "focus" | "short" | "long";
export type TimerStatus = "idle" | "running" | "paused";

export type TimerLink = { taskId: string | null; subjectId: string | null; label: string | null };

export type CompletedPhase = {
  mode: TimerMode;
  runId: string | null;
  startedAt: number;
  endedAt: number;
  focusedMs: number;
  link: TimerLink;
};

type TimerSettings = Pick<
  UserSettings,
  "focus_minutes" | "short_break_minutes" | "long_break_minutes" | "long_break_every" | "auto_start_breaks" | "auto_start_focus"
>;

type TimerState = {
  mode: TimerMode;
  /** Length of the current phase. */
  phaseMs: number;
  /** Time already run in this phase before the current running segment. */
  elapsedMs: number;
  /** Wall-clock start of the running segment, or null while idle or paused. */
  segmentStart: number | null;
  /** When the phase was first started. */
  phaseStartedAt: number | null;
  /** Id for the focus_sessions row, generated when a focus phase starts (makes logging idempotent). */
  runId: string | null;
  /** Focus phases completed in the current cycle (decides when the long break comes). */
  cycleCount: number;
  link: TimerLink;
  soundOn: boolean;
  notifyOn: boolean;

  start: () => void;
  pause: () => void;
  reset: () => void;
  setMode: (mode: TimerMode, settings: TimerSettings) => void;
  syncSettings: (settings: TimerSettings) => void;
  setLink: (link: TimerLink) => void;
  setSound: (on: boolean) => void;
  setNotify: (on: boolean) => void;
  /** Ends the current phase (naturally or early) and moves to the next one. */
  completePhase: (settings: TimerSettings, opts: { endedAt: number; early?: boolean }) => CompletedPhase;
  skipBreak: (settings: TimerSettings) => void;
};

export function phaseLength(mode: TimerMode, s: TimerSettings) {
  const minutes = mode === "focus" ? s.focus_minutes : mode === "short" ? s.short_break_minutes : s.long_break_minutes;
  return minutes * 60_000;
}

export function timerStatus(s: Pick<TimerState, "segmentStart" | "elapsedMs">): TimerStatus {
  if (s.segmentStart !== null) return "running";
  return s.elapsedMs > 0 ? "paused" : "idle";
}

export function elapsedNow(s: Pick<TimerState, "segmentStart" | "elapsedMs">, now = Date.now()) {
  return s.elapsedMs + (s.segmentStart !== null ? Math.max(0, now - s.segmentStart) : 0);
}

export function remainingMs(s: Pick<TimerState, "segmentStart" | "elapsedMs" | "phaseMs">, now = Date.now()) {
  return Math.max(0, s.phaseMs - elapsedNow(s, now));
}

const NO_LINK: TimerLink = { taskId: null, subjectId: null, label: null };

export const useTimer = create<TimerState>()(
  persist(
    (set, get) => ({
      mode: "focus",
      phaseMs: 25 * 60_000,
      elapsedMs: 0,
      segmentStart: null,
      phaseStartedAt: null,
      runId: null,
      cycleCount: 0,
      link: NO_LINK,
      soundOn: true,
      notifyOn: false,

      start: () => {
        const s = get();
        if (s.segmentStart !== null) return;
        const now = Date.now();
        set({
          segmentStart: now,
          phaseStartedAt: s.phaseStartedAt ?? now,
          runId: s.mode === "focus" ? (s.runId ?? crypto.randomUUID()) : null,
        });
      },
      pause: () => {
        const s = get();
        if (s.segmentStart === null) return;
        set({ elapsedMs: elapsedNow(s), segmentStart: null });
      },
      reset: () => set({ elapsedMs: 0, segmentStart: null, phaseStartedAt: null, runId: null }),
      setMode: (mode, settings) =>
        set({ mode, phaseMs: phaseLength(mode, settings), elapsedMs: 0, segmentStart: null, phaseStartedAt: null, runId: null }),
      syncSettings: (settings) => {
        const s = get();
        // A running or paused phase keeps its length; the change applies to the next one.
        if (timerStatus(s) === "idle") set({ phaseMs: phaseLength(s.mode, settings) });
      },
      setLink: (link) => set({ link }),
      setSound: (soundOn) => set({ soundOn }),
      setNotify: (notifyOn) => set({ notifyOn }),

      completePhase: (settings, { endedAt, early }) => {
        const s = get();
        const focusedMs = early ? elapsedNow(s, endedAt) : s.phaseMs;
        const completed: CompletedPhase = {
          mode: s.mode,
          runId: s.runId,
          startedAt: s.phaseStartedAt ?? endedAt - focusedMs,
          endedAt,
          focusedMs,
          link: s.link,
        };
        let cycleCount = s.cycleCount;
        let next: TimerMode;
        if (s.mode === "focus") {
          cycleCount += 1;
          next = cycleCount % settings.long_break_every === 0 ? "long" : "short";
        } else {
          next = "focus";
          if (s.mode === "long") cycleCount = 0;
        }
        // Auto-start only when the phase ended just now. After a long sleep the
        // next phase waits, instead of silently running out in the background.
        const fresh = Date.now() - endedAt < 5_000;
        const auto = fresh && (next === "focus" ? settings.auto_start_focus : settings.auto_start_breaks);
        const now = Date.now();
        set({
          mode: next,
          phaseMs: phaseLength(next, settings),
          elapsedMs: 0,
          segmentStart: auto ? now : null,
          phaseStartedAt: auto ? now : null,
          runId: auto && next === "focus" ? crypto.randomUUID() : null,
          cycleCount,
        });
        return completed;
      },
      skipBreak: (settings) =>
        set({ mode: "focus", phaseMs: phaseLength("focus", settings), elapsedMs: 0, segmentStart: null, phaseStartedAt: null, runId: null }),
    }),
    {
      name: "lifeos-timer",
      storage: createJSONStorage(() => localStorage),
      version: 1,
      skipHydration: true,
    },
  ),
);
