"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { SearchResult } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { unwrap } from "./core";
import { qk } from "./keys";

export function useSearch(query: string, perKind = 6) {
  const q = query.trim();
  return useQuery({
    queryKey: qk.search(`${perKind}:${q}`),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    queryFn: async () => unwrap(await getSupabase().rpc("search_everything", { q, per_kind: perKind })) as SearchResult[],
  });
}
