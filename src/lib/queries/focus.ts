"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FocusSession } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

const sb = getSupabase;

export function useFocusSessions(fromIso: string, toIso: string) {
  return useQuery({
    queryKey: qk.focusRange(fromIso, toIso),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await sb()
          .from("focus_sessions")
          .select("*")
          .gte("started_at", fromIso)
          .lt("started_at", toIso)
          .order("started_at", { ascending: false })
          .limit(5000),
      ) as FocusSession[],
  });
}

/** Logs study or focus time that was not tracked with the timer. */
export function useLogFocus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { minutes: number; endedAt?: Date; subjectId?: string | null; taskId?: string | null; note?: string }) => {
      const ended = input.endedAt ?? new Date();
      const started = new Date(ended.getTime() - input.minutes * 60_000);
      return unwrap(
        await sb()
          .from("focus_sessions")
          .insert({
            id: newId(),
            started_at: started.toISOString(),
            ended_at: ended.toISOString(),
            duration_seconds: Math.round(input.minutes * 60),
            subject_id: input.subjectId ?? null,
            task_id: input.taskId ?? null,
            note: input.note ?? "",
            source: "manual",
          })
          .select("*")
          .single(),
      ) as FocusSession;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.focus }),
    onError: (error) => toastError(error, "Could not log the time."),
  });
}

export function useDeleteFocusSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("focus_sessions").delete().eq("id", id)),
    onMutate: (id) => optimistic<FocusSession[]>(qc, qk.focus, (old) => removeById(old, id) ?? old),
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the session.");
    },
  });
}
