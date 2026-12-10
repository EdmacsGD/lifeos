"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useUser } from "@/components/app/session";
import type { Database, Habit, HabitLog } from "@/lib/database.types";
import { addDaysToKey, type DateKey } from "@/lib/dates";
import { getSupabase } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/paginate";
import { optimistic, removeById, replaceById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

type HabitInsert = Database["public"]["Tables"]["habits"]["Insert"];
type HabitPatch = Database["public"]["Tables"]["habits"]["Update"];
const sb = getSupabase;

/** How far back logs are loaded: enough for heatmaps, streaks and the 30-day rate. */
export const HABIT_HISTORY_DAYS = 400;

export function useHabits() {
  return useQuery({
    queryKey: qk.habits,
    queryFn: async () =>
      unwrap(await sb().from("habits").select("*").order("position").order("created_at")) as Habit[],
  });
}

export function useHabitLogs(today: DateKey) {
  const from = addDaysToKey(today, -HABIT_HISTORY_DAYS);
  return useQuery({
    queryKey: qk.habitLogsFrom(from),
    queryFn: () =>
      fetchAllRows<HabitLog>((a, b) => sb().from("habit_logs").select("*").gte("log_date", from).order("log_date").order("habit_id").range(a, b)),
  });
}

/** Counts per habit per day, for streaks and grids. */
export function countsByHabit(logs: readonly HabitLog[] | undefined) {
  const map = new Map<string, Map<DateKey, number>>();
  for (const log of logs ?? []) {
    let m = map.get(log.habit_id);
    if (!m) map.set(log.habit_id, (m = new Map()));
    m.set(log.log_date, log.count);
  }
  return map;
}

/** Sets a habit's count for a day. 0 removes the log. */
export function useSetHabitCount() {
  const qc = useQueryClient();
  const { id: userId } = useUser();
  return useMutation({
    mutationFn: async ({ habitId, date, count }: { habitId: string; date: DateKey; count: number }) => {
      if (count <= 0) {
        unwrapVoid(await sb().from("habit_logs").delete().eq("habit_id", habitId).eq("log_date", date));
        return;
      }
      unwrapVoid(
        await sb()
          .from("habit_logs")
          .upsert({ habit_id: habitId, log_date: date, count: Math.min(count, 999) }, { onConflict: "habit_id,log_date" }),
      );
    },
    onMutate: ({ habitId, date, count }) =>
      optimistic<HabitLog[]>(qc, qk.habitLogs, (old) => {
        const rest = old.filter((l) => !(l.habit_id === habitId && l.log_date === date));
        if (count <= 0) return rest;
        return [...rest, { habit_id: habitId, user_id: userId, log_date: date, count, updated_at: new Date().toISOString() }];
      }),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not update the habit.");
    },
  });
}

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: HabitInsert) => {
      const habits = qc.getQueryData<Habit[]>(qk.habits) ?? [];
      return unwrap(await sb().from("habits").insert({ ...input, position: habits.length }).select("*").single()) as Habit;
    },
    onSuccess: (habit) => {
      qc.setQueryData<Habit[]>(qk.habits, (old) => [...(old ?? []), habit]);
      toast.success("Habit added", { description: habit.name });
    },
    onError: (error) => toastError(error, "Could not add the habit."),
  });
}

export function useUpdateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: HabitPatch }) =>
      unwrap(await sb().from("habits").update(patch).eq("id", id).select("*").single()) as Habit,
    onMutate: ({ id, patch }) => optimistic<Habit[]>(qc, qk.habits, (old) => replaceById(old, id, patch as Partial<Habit>) ?? old),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the habit.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.habits }),
  });
}

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("habits").delete().eq("id", id)),
    onMutate: async (id) => {
      const r1 = await optimistic<Habit[]>(qc, qk.habits, (old) => removeById(old, id) ?? old);
      const r2 = await optimistic<HabitLog[]>(qc, qk.habitLogs, (old) => old.filter((l) => l.habit_id !== id));
      return () => {
        r1();
        r2();
      };
    },
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the habit.");
    },
    onSuccess: () => toast.success("Habit deleted"),
  });
}
