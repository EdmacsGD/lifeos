"use client";

import { Pause, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatClock } from "@/components/focus/timer-engine";
import { unlockAudio } from "@/lib/sound";
import { cn } from "@/lib/utils";
import { remainingMs, timerStatus, useTimer } from "@/stores/timer";

const noop = () => () => {};

/** Small live timer shown in the navigation while a session is running or paused. */
export function TimerPill({ className }: { className?: string }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const s = useTimer();
  const status = timerStatus(s);
  const [, force] = useState(0);
  useEffect(() => {
    if (status !== "running") return;
    const id = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [status]);

  if (!mounted || status === "idle") return null;
  const isFocus = s.mode === "focus";
  return (
    <div
      className={cn(
        "flex items-center gap-1 rounded-full border border-line bg-surface py-1 pl-1 pr-3 shadow-soft",
        className,
      )}
    >
      <button
        type="button"
        aria-label={status === "running" ? "Pause timer" : "Resume timer"}
        onClick={() => {
          unlockAudio();
          if (status === "running") s.pause();
          else s.start();
        }}
        className={cn(
          "inline-flex size-7 items-center justify-center rounded-full text-white",
          isFocus ? "bg-accent" : "bg-success",
        )}
      >
        {status === "running" ? <Pause className="size-3.5" fill="currentColor" /> : <Play className="size-3.5" fill="currentColor" />}
      </button>
      <Link href="/focus" className="flex items-baseline gap-1.5 pl-1">
        <span className="font-display text-[15px] font-semibold tabular">{formatClock(remainingMs(s))}</span>
        <span className="text-[12px] text-ink-3">{isFocus ? (s.link.label ?? "Focus") : "Break"}</span>
      </Link>
    </div>
  );
}
