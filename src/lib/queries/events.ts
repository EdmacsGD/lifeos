"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays } from "date-fns";
import { toast } from "sonner";
import { useUser } from "@/components/app/session";
import type { CalendarEvent, Database } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

type EventInsert = Database["public"]["Tables"]["events"]["Insert"];
type EventPatch = Database["public"]["Tables"]["events"]["Update"];
const sb = getSupabase;

/**
 * Events that can appear between `from` and `to` (local dates). The query is one
 * day wider on each side because all-day events are stored at 00:00 UTC; the exact
 * filtering happens in expandOccurrences.
 */
export function useEventsInRange(from: Date, to: Date) {
  const qFrom = addDays(from, -1).toISOString();
  const qTo = addDays(to, 1).toISOString();
  return useQuery({
    queryKey: qk.eventsRange(qFrom, qTo),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await sb()
          .from("events")
          .select("*")
          .lt("starts_at", qTo)
          .or(`ends_at.gte."${qFrom}",recurrence.neq.none`)
          .order("starts_at")
          .limit(2000),
      ) as CalendarEvent[],
  });
}

export function useCreateEvent() {
  const qc = useQueryClient();
  const { id: userId } = useUser();
  return useMutation({
    mutationFn: async (input: EventInsert) => unwrap(await sb().from("events").insert(input).select("*").single()) as CalendarEvent,
    onMutate: async (input) => {
      input.id ??= newId();
      const now = new Date().toISOString();
      const draft: CalendarEvent = {
        description: "", location: "", all_day: false, color: "blue", recurrence: "none", recurrence_until: null,
        ...input, id: input.id, user_id: userId, created_at: now, updated_at: now,
      } as CalendarEvent;
      return optimistic<CalendarEvent[]>(qc, qk.events, (old) => [...old, draft]);
    },
    onError: (error, _input, rollback) => {
      rollback?.();
      toastError(error, "Could not add the event.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.events }),
  });
}

export function useUpdateEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: EventPatch }) =>
      unwrap(await sb().from("events").update(patch).eq("id", id).select("*").single()) as CalendarEvent,
    onMutate: ({ id, patch }) =>
      optimistic<CalendarEvent[]>(qc, qk.events, (old) => old.map((e) => (e.id === id ? ({ ...e, ...patch } as CalendarEvent) : e))),
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the event.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.events }),
  });
}

export function useDeleteEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (event: CalendarEvent) => unwrapVoid(await sb().from("events").delete().eq("id", event.id)),
    onMutate: (event) => optimistic<CalendarEvent[]>(qc, qk.events, (old) => removeById(old, event.id) ?? old),
    onError: (error, _e, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the event.");
    },
    onSuccess: (_d, event) => {
      toast("Event deleted", {
        description: event.title,
        action: {
          label: "Undo",
          onClick: async () => {
            const { error } = await sb().from("events").insert(event);
            if (error) toastError(error, "Could not restore the event.");
            await qc.invalidateQueries({ queryKey: qk.events });
          },
        },
      });
    },
  });
}
