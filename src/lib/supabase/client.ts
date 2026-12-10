"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/env";

export type Supabase = SupabaseClient<Database>;

let client: Supabase | undefined;

/** Browser client. One instance per tab, so auth state and caches are shared. */
export function getSupabase(): Supabase {
  client ??= createBrowserClient<Database>(SUPABASE_URL, SUPABASE_KEY);
  return client;
}
