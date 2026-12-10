"use client";

import type { PostgrestError } from "@supabase/supabase-js";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";

/** Supabase returns { data, error }. Throwing lets TanStack Query handle failures. */
export function unwrap<T>(result: { data: T | null; error: PostgrestError | null }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

export function unwrapVoid(result: { error: PostgrestError | null }) {
  if (result.error) throw result.error;
}

/**
 * Applies an optimistic change to every cached query that starts with `key` and
 * returns a function that restores the previous data if the request fails.
 */
export async function optimistic<T>(qc: QueryClient, key: QueryKey, update: (old: T) => T): Promise<() => void> {
  await qc.cancelQueries({ queryKey: key });
  const snapshots = qc.getQueriesData<T>({ queryKey: key });
  for (const [k, data] of snapshots) {
    if (data !== undefined) qc.setQueryData<T>(k, update(data));
  }
  return () => {
    for (const [k, data] of snapshots) qc.setQueryData(k, data);
  };
}

export function toastError(error: unknown, fallback?: string) {
  toast.error(errorMessage(error, fallback));
}

export function replaceById<T extends { id: string }>(list: T[] | undefined, id: string, patch: Partial<T>): T[] | undefined {
  return list?.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

export function removeById<T extends { id: string }>(list: T[] | undefined, id: string): T[] | undefined {
  return list?.filter((item) => item.id !== id);
}
