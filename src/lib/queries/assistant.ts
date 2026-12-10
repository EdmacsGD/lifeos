"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import type { AiConversation } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { optimistic, removeById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

const sb = getSupabase;

export type AiStatus = { configured: true; provider: string; model: string; dailyLimit: number } | { configured: false; reason: string };

export function useAiStatus() {
  return useQuery({
    queryKey: qk.aiStatus,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch("/api/assistant", { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Could not reach the assistant.");
      return (await res.json()) as AiStatus;
    },
  });
}

export function useConversations() {
  return useQuery({
    queryKey: qk.conversations,
    queryFn: async () =>
      unwrap(await sb().from("ai_conversations").select("*").order("updated_at", { ascending: false }).limit(100)) as AiConversation[],
  });
}

export function useConversationMessages(id: string | null) {
  return useQuery({
    queryKey: qk.messages(id ?? "none"),
    enabled: Boolean(id),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const rows = unwrap(await sb().from("ai_messages").select("message").eq("conversation_id", id!).order("seq").limit(400)) as { message: unknown }[];
      return rows.map((r) => r.message as UIMessage);
    },
  });
}

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("ai_conversations").delete().eq("id", id)),
    onMutate: (id) => optimistic<AiConversation[]>(qc, qk.conversations, (old) => removeById(old, id) ?? old),
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the conversation.");
    },
    onSuccess: (_d, id) => qc.removeQueries({ queryKey: qk.messages(id) }),
  });
}
