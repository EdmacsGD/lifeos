import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <Logo />
      <div className="space-y-2">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">This page does not exist</h1>
        <p className="text-sm text-ink-2">The link may be old, or the item was deleted.</p>
      </div>
      <Link href="/dashboard" className="inline-flex h-10 w-fit items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-ink">
        Go to the dashboard
      </Link>
    </main>
  );
}
