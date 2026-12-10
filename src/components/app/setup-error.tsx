import Link from "next/link";
import { Logo } from "@/components/app/logo";

/** Shown when the app can reach Supabase but the database is not ready. */
export function SetupError({ code, message }: { code?: string; message?: string }) {
  const missingSchema = code === "42P01" || code === "PGRST205" || code === "PGRST202" || /does not exist|schema cache/i.test(message ?? "");
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-6 px-6 py-16">
      <Logo />
      <div className="space-y-3">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
          {missingSchema ? "The database is not set up yet" : "LIFEOS could not load your account"}
        </h1>
        {missingSchema ? (
          <p className="text-sm leading-relaxed text-ink-2">
            Run <code className="rounded bg-surface-2 px-1.5 py-0.5">supabase/migrations/20261210141144_lifeos_schema.sql</code> in
            your Supabase project (Dashboard, SQL Editor, paste the file, Run), then reload this page. The setup guide in
            docs/SETUP.md walks through it.
          </p>
        ) : (
          <p className="text-sm leading-relaxed text-ink-2">
            The server answered with: {message ?? "an unknown error"}
            {code ? ` (code ${code})` : ""}. Reload the page. If it keeps happening, sign out and back in.
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <Link href="/dashboard" className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-ink">
          Reload
        </Link>
        <Link href="/login" className="inline-flex h-10 items-center rounded-control bg-surface-2 px-4 text-sm font-medium">
          Sign in again
        </Link>
      </div>
    </main>
  );
}
