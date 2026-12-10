// Public Supabase settings. NEXT_PUBLIC_ variables are inlined into the browser
// bundle at build time, so they must be referenced literally (no dynamic keys).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

// New projects use publishable keys (sb_publishable_...). The legacy anon key
// still works as a fallback for older projects.
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = SUPABASE_URL.length > 0 && SUPABASE_KEY.length > 0;
