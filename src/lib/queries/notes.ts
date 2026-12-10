"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Note } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

const sb = getSupabase;

export type NoteSummary = Pick<Note, "id" | "title" | "preview" | "tags" | "pinned" | "created_at" | "updated_at">;

const SUMMARY = "id,title,preview,tags,pinned,created_at,updated_at";

export function useNotes() {
  return useQuery({
    queryKey: qk.notes,
    queryFn: async () =>
      unwrap(
        await sb().from("notes").select(SUMMARY).order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(2000),
      ) as NoteSummary[],
  });
}

export function useNote(id: string) {
  return useQuery({
    queryKey: qk.note(id),
    queryFn: async () => unwrap(await sb().from("notes").select("*").eq("id", id).maybeSingle()) as Note | null,
    // An open editor is the source of truth; never overwrite it with a background refetch.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
}

export function useCreateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title?: string; content?: string; content_text?: string; tags?: string[] }) =>
      unwrap(await sb().from("notes").insert({ id: newId(), ...input }).select("*").single()) as Note,
    onSuccess: (note) => {
      qc.setQueryData(qk.note(note.id), note);
      qc.setQueryData<NoteSummary[]>(qk.notes, (old) => [note, ...(old ?? [])]);
    },
    onError: (error) => toastError(error, "Could not create the note."),
  });
}

export type NoteDraft = Pick<Note, "title" | "content" | "content_text" | "tags" | "pinned">;

export function useSaveNote(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["save-note", id],
    mutationFn: async (draft: Partial<NoteDraft>) =>
      unwrap(await sb().from("notes").update(draft).eq("id", id).select(SUMMARY).single()) as NoteSummary,
    onMutate: (draft) => {
      const now = new Date().toISOString();
      qc.setQueryData<Note | null>(qk.note(id), (old) => (old ? { ...old, ...draft, updated_at: now } : old));
      qc.setQueryData<NoteSummary[]>(qk.notes, (old) =>
        old?.map((n) =>
          n.id === id
            ? { ...n, ...draft, preview: draft.content_text !== undefined ? draft.content_text.slice(0, 240) : n.preview, updated_at: now }
            : n,
        ),
      );
    },
    onSuccess: (summary) => {
      qc.setQueryData<NoteSummary[]>(qk.notes, (old) => old?.map((n) => (n.id === id ? summary : n)));
    },
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (note: Note) => unwrapVoid(await sb().from("notes").delete().eq("id", note.id)),
    onMutate: (note) => optimistic<NoteSummary[]>(qc, qk.notes, (old) => removeById(old, note.id) ?? old),
    onError: (error, _n, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the note.");
    },
    onSuccess: (_d, note) => {
      qc.removeQueries({ queryKey: qk.note(note.id) });
      toast("Note deleted", {
        description: note.title || "Untitled note",
        action: {
          label: "Undo",
          onClick: async () => {
            const { title, content, content_text, tags, pinned, id, created_at } = note;
            const { error } = await sb().from("notes").insert({ id, title, content, content_text, tags, pinned, created_at });
            if (error) toastError(error, "Could not restore the note.");
            await qc.invalidateQueries({ queryKey: qk.notes });
          },
        },
      });
    },
  });
}
