"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Database, Goal, GoalEntry, GoalMilestone } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, replaceById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

type GoalInsert = Database["public"]["Tables"]["goals"]["Insert"];
type GoalPatch = Database["public"]["Tables"]["goals"]["Update"];
const sb = getSupabase;

export function useGoals() {
  return useQuery({
    queryKey: qk.goals,
    queryFn: async () => unwrap(await sb().from("goals").select("*").order("created_at", { ascending: false })) as Goal[],
  });
}

/** All milestones of all goals: small, and needed for every progress bar. */
export function useMilestones() {
  return useQuery({
    queryKey: qk.milestones,
    queryFn: async () =>
      unwrap(await sb().from("goal_milestones").select("*").order("position").order("created_at")) as GoalMilestone[],
  });
}

export function useGoalEntries(goalId: string) {
  return useQuery({
    queryKey: qk.goalEntries(goalId),
    queryFn: async () =>
      unwrap(await sb().from("goal_entries").select("*").eq("goal_id", goalId).order("created_at")) as GoalEntry[],
  });
}

export function useCreateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ goal, milestones }: { goal: GoalInsert; milestones: string[] }) => {
      const id = newId();
      const created = unwrap(await sb().from("goals").insert({ ...goal, id }).select("*").single()) as Goal;
      if (milestones.length > 0) {
        unwrapVoid(
          await sb()
            .from("goal_milestones")
            .insert(milestones.map((title, position) => ({ goal_id: id, title, position }))),
        );
      }
      return created;
    },
    onSuccess: (goal) => {
      qc.setQueryData<Goal[]>(qk.goals, (old) => [goal, ...(old ?? [])]);
      void qc.invalidateQueries({ queryKey: qk.milestones });
    },
    onError: (error) => toastError(error, "Could not create the goal."),
  });
}

export function useUpdateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: GoalPatch }) =>
      unwrap(await sb().from("goals").update(patch).eq("id", id).select("*").single()) as Goal,
    onMutate: ({ id, patch }) => optimistic<Goal[]>(qc, qk.goals, (old) => replaceById(old, id, patch as Partial<Goal>) ?? old),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the goal.");
    },
    onSuccess: (goal) => qc.setQueryData<Goal[]>(qk.goals, (old) => old?.map((g) => (g.id === goal.id ? goal : g))),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("goals").delete().eq("id", id)),
    onMutate: (id) => optimistic<Goal[]>(qc, qk.goals, (old) => removeById(old, id) ?? old),
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the goal.");
    },
    onSuccess: () => {
      toast.success("Goal deleted");
      void qc.invalidateQueries({ queryKey: qk.tasks });
      void qc.invalidateQueries({ queryKey: qk.habits });
    },
  });
}

export function useSaveMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: Partial<Pick<GoalMilestone, "title" | "completed_at" | "goal_id" | "position">> }) =>
      id
        ? (unwrap(await sb().from("goal_milestones").update(values).eq("id", id).select("*").single()) as GoalMilestone)
        : (unwrap(
            await sb()
              .from("goal_milestones")
              .insert({ goal_id: values.goal_id!, title: values.title ?? "", position: values.position ?? 0 })
              .select("*")
              .single(),
          ) as GoalMilestone),
    onMutate: ({ id, values }) =>
      id ? optimistic<GoalMilestone[]>(qc, qk.milestones, (old) => replaceById<GoalMilestone>(old, id, values) ?? old) : undefined,
    onSuccess: (m) =>
      qc.setQueryData<GoalMilestone[]>(qk.milestones, (old) => {
        const list = old ?? [];
        return list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m];
      }),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the milestone.");
    },
  });
}

export function useDeleteMilestone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("goal_milestones").delete().eq("id", id)),
    onMutate: (id) => optimistic<GoalMilestone[]>(qc, qk.milestones, (old) => removeById(old, id) ?? old),
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the milestone.");
    },
  });
}

/** Adds progress to a numeric goal. A database trigger applies the delta to current_value. */
export function useAddGoalEntry(goalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ delta, note }: { delta: number; note: string }) =>
      unwrap(await sb().from("goal_entries").insert({ goal_id: goalId, delta, note }).select("*").single()) as GoalEntry,
    onMutate: ({ delta }) =>
      optimistic<Goal[]>(qc, qk.goals, (old) =>
        old.map((g) => (g.id === goalId ? { ...g, current_value: Math.round((g.current_value + delta) * 100) / 100 } : g)),
      ),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not add the progress.");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.goalEntries(goalId) });
      void qc.invalidateQueries({ queryKey: qk.goals });
    },
  });
}

export function useDeleteGoalEntry(goalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (entry: GoalEntry) => unwrapVoid(await sb().from("goal_entries").delete().eq("id", entry.id)),
    onMutate: (entry) =>
      optimistic<Goal[]>(qc, qk.goals, (old) =>
        old.map((g) => (g.id === goalId ? { ...g, current_value: Math.round((g.current_value - entry.delta) * 100) / 100 } : g)),
      ),
    onError: (error, _e, rollback) => {
      rollback?.();
      toastError(error, "Could not remove the entry.");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.goalEntries(goalId) });
      void qc.invalidateQueries({ queryKey: qk.goals });
    },
  });
}
