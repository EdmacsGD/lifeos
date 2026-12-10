import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/app/logo";

export const metadata: Metadata = { title: "Link problem" };

async function Reason({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  const expired = !reason || /expired|invalid|missing|code verifier|already/i.test(reason);
  return (
    <p className="text-sm leading-relaxed text-ink-2">
      {expired
        ? "The link has expired, was already used, or was opened in a different browser than the one you signed up in."
        : reason}{" "}
      If you just confirmed your email, your account is probably active already: try signing in.
    </p>
  );
}

export default function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <Logo />
      <div className="space-y-3">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">That link did not work</h1>
        <Suspense fallback={<p className="text-sm text-ink-2">Checking the link...</p>}>
          <Reason searchParams={searchParams as Promise<{ reason?: string }>} />
        </Suspense>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/login" className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-ink">
          Sign in
        </Link>
        <Link href="/forgot-password" className="inline-flex h-10 items-center rounded-control bg-surface-2 px-4 text-sm font-medium">
          Request a new link
        </Link>
      </div>
    </main>
  );
}
