"use client";

import { useSyncExternalStore } from "react";
import { todayKey, type DateKey } from "@/lib/dates";

let current: DateKey | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function check() {
  const next = todayKey();
  if (next !== current) {
    current = next;
    for (const l of listeners) l();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    timer = setInterval(check, 30_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timer) clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    }
  };
}

/** Today's date key. Re-renders at midnight, so a tab left open rolls over to the new day. */
export function useToday(): DateKey {
  return useSyncExternalStore(
    subscribe,
    () => (current ??= todayKey()),
    () => "1970-01-01",
  );
}
