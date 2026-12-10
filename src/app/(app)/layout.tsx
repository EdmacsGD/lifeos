import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AppProviders } from "@/components/app/app-providers";
import { SetupError } from "@/components/app/setup-error";
import { AppShell, ShellSkeleton } from "@/components/layout/app-shell";
import type { UserSettings } from "@/lib/database.types";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export default function AppLayout({ children }: { children: ReactNode }) {
  // Reading cookies makes this part dynamic, so it sits inside Suspense: the
  // skeleton is the instant static shell, the signed-in app streams in after it.
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <SignedInApp>{children}</SignedInApp>
    </Suspense>
  );
}

async function SignedInApp({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured) redirect("/");

  // The Supabase client reads the clock (token expiry) as soon as it is created.
  // With Partial Prefetching, cookies() also resolves during runtime prefetches,
  // so end the prerender here: everything below is per-user, request-time work.
  await io();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const claims = auth?.claims;
  if (!claims?.sub) redirect("/login");

  let { data: settings, error } = await supabase.from("user_settings").select("*").maybeSingle();
  if (!error && !settings) {
    // Accounts created before the schema existed get their defaults now.
    const setup = await supabase.rpc("ensure_user_setup");
    error = setup.error;
    if (!error) ({ data: settings, error } = await supabase.from("user_settings").select("*").maybeSingle());
  }
  if (error || !settings) return <SetupError code={error?.code} message={error?.message} />;

  return (
    <AppProviders user={{ id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" }} settings={settings as UserSettings}>
      <AppShell>{children}</AppShell>
    </AppProviders>
  );
}
