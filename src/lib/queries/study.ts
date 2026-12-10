"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Database, StudyItem, StudySession, Subject } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, replaceById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

type ItemInsert = Database["public"]["Tables"]["study_items"]["Insert"];
type ItemPatch = Database["public"]["Tables"]["study_items"]["Update"];
type SessionInsert = Database["public"]["Tables"]["study_sessions"]["Insert"];
type SessionPatch = Database["public"]["Tables"]["study_sessions"]["Update"];
const sb = getSupabase;

export function useSubjects() {
  return useQuery({
    queryKey: qk.subjects,
    queryFn: async () => unwrap(await sb().from("subjects").select("*").order("name")) as Subject[],
    staleTime: 5 * 60_000,
  });
}

export function useSaveSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: Partial<Pick<Subject, "name" | "color" | "weekly_goal_minutes" | "archived_at">> }) =>
      id
        ? (unwrap(await sb().from("subjects").update(values).eq("id", id).select("*").single()) as Subject)
        : (unwrap(await sb().from("subjects").insert({ name: values.name ?? "", ...values }).select("*").single()) as Subject),
    onSuccess: (subject) =>
      qc.setQueryData<Subject[]>(qk.subjects, (old) => {
        const list = old ?? [];
        return list.some((s) => s.id === subject.id) ? list.map((s) => (s.id === subject.id ? subject : s)) : [...list, subject];
      }),
    onError: (error) => toastError(error, "Could not save the subject."),
  });
}

export function useDeleteSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("subjects").delete().eq("id", id)),
    onMutate: (id) => optimistic<Subject[]>(qc, qk.subjects, (old) => removeById(old, id) ?? old),
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the subject.");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.studyItems });
      void qc.invalidateQueries({ queryKey: qk.studySessions });
    },
  });
}

export function useStudyItems() {
  return useQuery({
    queryKey: qk.studyItems,
    queryFn: async () =>
      unwrap(await sb().from("study_items").select("*").order("due_date", { ascending: true, nullsFirst: false }).limit(3000)) as StudyItem[],
  });
}

export function useSaveStudyItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: ItemInsert | ItemPatch }) =>
      id
        ? (unwrap(await sb().from("study_items").update(values).eq("id", id).select("*").single()) as StudyItem)
        : (unwrap(await sb().from("study_items").insert({ id: newId(), ...(values as ItemInsert) }).select("*").single()) as StudyItem),
    onMutate: ({ id, values }) =>
      id ? optimistic<StudyItem[]>(qc, qk.studyItems, (old) => replaceById(old, id, values as Partial<StudyItem>) ?? old) : undefined,
    onSuccess: (item) =>
      qc.setQueryData<StudyItem[]>(qk.studyItems, (old) => {
        const list = old ?? [];
        return list.some((s) => s.id === item.id) ? list.map((s) => (s.id === item.id ? item : s)) : [...list, item];
      }),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save.");
    },
  });
}

export function useToggleStudyItem() {
  const save = useSaveStudyItem();
  return (item: StudyItem) => {
    const done = item.status !== "done";
    save.mutate({ id: item.id, values: { status: done ? "done" : "todo", completed_at: done ? new Date().toISOString() : null } });
  };
}

export function useDeleteStudyItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: StudyItem) => unwrapVoid(await sb().from("study_items").delete().eq("id", item.id)),
    onMutate: (item) => optimistic<StudyItem[]>(qc, qk.studyItems, (old) => removeById(old, item.id) ?? old),
    onError: (error, _i, rollback) => {
      rollback?.();
      toastError(error, "Could not delete.");
    },
    onSuccess: (_d, item) =>
      toast("Deleted", {
        description: item.title,
        action: {
          label: "Undo",
          onClick: async () => {
            const { error } = await sb().from("study_items").insert(item);
            if (error) toastError(error, "Could not restore it.");
            await qc.invalidateQueries({ queryKey: qk.studyItems });
          },
        },
      }),
  });
}

export function useStudySessions(fromIso: string, toIso: string) {
  return useQuery({
    queryKey: qk.studySessionsRange(fromIso, toIso),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await sb().from("study_sessions").select("*").gte("starts_at", fromIso).lt("starts_at", toIso).order("starts_at"),
      ) as StudySession[],
  });
}

export function useSaveStudySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: SessionInsert | SessionPatch }) =>
      id
        ? (unwrap(await sb().from("study_sessions").update(values).eq("id", id).select("*").single()) as StudySession)
        : (unwrap(await sb().from("study_sessions").insert({ id: newId(), ...(values as SessionInsert) }).select("*").single()) as StudySession),
    onMutate: ({ id, values }) =>
      id ? optimistic<StudySession[]>(qc, qk.studySessions, (old) => replaceById(old, id, values as Partial<StudySession>) ?? old) : undefined,
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the session.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.studySessions }),
  });
}

export function useDeleteStudySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("study_sessions").delete().eq("id", id)),
    onMutate: (id) => optimistic<StudySession[]>(qc, qk.studySessions, (old) => removeById(old, id) ?? old),
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the session.");
    },
  });
}
