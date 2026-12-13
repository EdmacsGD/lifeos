"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useUser } from "@/components/app/session";
import type { Database, Task, TaskList } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/paginate";
import { newId } from "@/lib/utils";
import { optimistic, removeById, replaceById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

type TaskInsert = Database["public"]["Tables"]["tasks"]["Insert"];
type TaskPatch = Database["public"]["Tables"]["tasks"]["Update"];

const sb = getSupabase;

/** Open tasks plus every subtask (open or done), so subtask counts are always right. */
export function useActiveTasks() {
  return useQuery({
    queryKey: qk.openTasks,
    queryFn: () =>
      fetchAllRows<Task>((a, b) =>
        sb().from("tasks").select("*").or("completed_at.is.null,parent_id.not.is.null").order("created_at", { ascending: true }).order("id").range(a, b),
      ),
  });
}

/** Recently completed top-level tasks. */
export function useCompletedTasks(enabled = true) {
  return useQuery({
    queryKey: qk.completedTasks,
    enabled,
    queryFn: async () =>
      unwrap(
        await sb()
          .from("tasks")
          .select("*")
          .is("parent_id", null)
          .not("completed_at", "is", null)
          .order("completed_at", { ascending: false })
          .limit(300),
      ) as Task[],
  });
}

/** Every task linked to a goal, done or not. */
export function useGoalTasks(goalId: string) {
  return useQuery({
    queryKey: ["tasks", "goal", goalId],
    queryFn: async () =>
      unwrap(await sb().from("tasks").select("*").eq("goal_id", goalId).order("created_at")) as Task[],
  });
}

export function useTaskLists() {
  return useQuery({
    queryKey: qk.taskLists,
    queryFn: async () =>
      unwrap(await sb().from("task_lists").select("*").order("position").order("created_at")) as TaskList[],
    staleTime: 5 * 60_000,
  });
}

function draftTask(userId: string, input: TaskInsert): Task {
  const now = new Date().toISOString();
  return {
    id: input.id ?? newId(),
    user_id: userId,
    list_id: input.list_id ?? null,
    parent_id: input.parent_id ?? null,
    goal_id: input.goal_id ?? null,
    title: input.title,
    notes: input.notes ?? "",
    priority: input.priority ?? 0,
    due_date: input.due_date ?? null,
    due_time: input.due_time ?? null,
    completed_at: input.completed_at ?? null,
    created_at: now,
    updated_at: now,
  };
}

function isActive(t: Task) {
  return t.completed_at === null || t.parent_id !== null;
}

/** Puts a task into whichever caches it belongs in, and removes it from the rest. */
function placeTask(qc: QueryClient, task: Task) {
  qc.setQueryData<Task[]>(qk.openTasks, (old) => {
    if (!old) return old;
    const without = old.filter((t) => t.id !== task.id);
    return isActive(task) ? [...without, task] : without;
  });
  qc.setQueryData<Task[]>(qk.completedTasks, (old) => {
    if (!old) return old;
    const without = old.filter((t) => t.id !== task.id);
    return !isActive(task) ? [task, ...without] : without;
  });
  for (const [key, data] of qc.getQueriesData<Task[]>({ queryKey: ["tasks", "goal"] })) {
    if (!data) continue;
    const goalId = key[2];
    const without = data.filter((t) => t.id !== task.id);
    qc.setQueryData(key, task.goal_id === goalId ? [...without, task] : without);
  }
}

function findTask(qc: QueryClient, id: string): Task | undefined {
  for (const [, data] of qc.getQueriesData<Task[]>({ queryKey: qk.tasks })) {
    const hit = data?.find((t) => t.id === id);
    if (hit) return hit;
  }
  return undefined;
}

export function useCreateTask() {
  const qc = useQueryClient();
  const { id: userId } = useUser();
  return useMutation({
    mutationFn: async (input: TaskInsert) => unwrap(await sb().from("tasks").insert(input).select("*").single()) as Task,
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: qk.tasks });
      const draft = draftTask(userId, input);
      input.id = draft.id;
      placeTask(qc, draft);
      return draft;
    },
    onError: (error, _input, draft) => {
      if (draft) {
        qc.setQueriesData<Task[]>({ queryKey: qk.tasks }, (old) => removeById(old, draft.id));
      }
      toastError(error, "Could not add the task.");
    },
    onSuccess: (task) => placeTask(qc, task),
  });
}

export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TaskPatch }) =>
      unwrap(await sb().from("tasks").update(patch).eq("id", id).select("*").single()) as Task,
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: qk.tasks });
      const before = findTask(qc, id);
      if (before) placeTask(qc, { ...before, ...patch } as Task);
      return before;
    },
    onError: (error, _vars, before) => {
      if (before) placeTask(qc, before);
      toastError(error, "Could not save the task.");
    },
    onSuccess: (task) => placeTask(qc, task),
  });
}

/** Completing a task shows a short Undo toast, the way people expect from a to-do app. */
export function useToggleTask() {
  const update = useUpdateTask();
  return (task: Task) => {
    const completed_at = task.completed_at ? null : new Date().toISOString();
    update.mutate({ id: task.id, patch: { completed_at } });
    if (completed_at && task.parent_id === null) {
      toast.success("Task completed", {
        description: task.title,
        action: { label: "Undo", onClick: () => update.mutate({ id: task.id, patch: { completed_at: null } }) },
      });
    }
  };
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (task: Task) => unwrapVoid(await sb().from("tasks").delete().eq("id", task.id)),
    onMutate: async (task) => {
      await qc.cancelQueries({ queryKey: qk.tasks });
      const all = qc.getQueryData<Task[]>(qk.openTasks) ?? [];
      const subtasks = all.filter((t) => t.parent_id === task.id);
      const rollback = await optimistic<Task[]>(qc, qk.tasks, (old) =>
        old.filter((t) => t.id !== task.id && t.parent_id !== task.id),
      );
      return { rollback, subtasks };
    },
    onError: (error, _task, ctx) => {
      ctx?.rollback();
      toastError(error, "Could not delete the task.");
    },
    onSuccess: (_data, task, ctx) => {
      toast("Task deleted", {
        description: task.title,
        action: {
          label: "Undo",
          onClick: async () => {
            const rows = [task, ...(ctx?.subtasks ?? [])];
            const { error } = await sb().from("tasks").insert(rows);
            if (error) toastError(error, "Could not restore the task.");
            await qc.invalidateQueries({ queryKey: qk.tasks });
          },
        },
      });
    },
  });
}

export function useCreateList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; color: TaskList["color"] }) => {
      const lists = qc.getQueryData<TaskList[]>(qk.taskLists) ?? [];
      return unwrap(
        await sb().from("task_lists").insert({ ...input, position: lists.length }).select("*").single(),
      ) as TaskList;
    },
    onSuccess: (list) => qc.setQueryData<TaskList[]>(qk.taskLists, (old) => [...(old ?? []), list]),
    onError: (error) => toastError(error, "Could not create the list."),
  });
}

export function useUpdateList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<TaskList, "name" | "color">> }) =>
      unwrap(await sb().from("task_lists").update(patch).eq("id", id).select("*").single()) as TaskList,
    onMutate: ({ id, patch }) => optimistic<TaskList[]>(qc, qk.taskLists, (old) => replaceById<TaskList>(old, id, patch) ?? old),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the list.");
    },
  });
}

export function useDeleteList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("task_lists").delete().eq("id", id)),
    onMutate: async (id) => {
      const r1 = await optimistic<TaskList[]>(qc, qk.taskLists, (old) => removeById(old, id) ?? old);
      // The database moves the list's tasks to the Inbox (list_id becomes null).
      const r2 = await optimistic<Task[]>(qc, qk.tasks, (old) => old.map((t) => (t.list_id === id ? { ...t, list_id: null } : t)));
      return () => {
        r1();
        r2();
      };
    },
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the list.");
    },
    onSuccess: () => toast.success("List deleted. Its tasks moved to the Inbox."),
  });
}
