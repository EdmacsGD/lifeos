import { CalendarDays, Flame, GraduationCap, ListTodo, Lock, NotebookPen, Search, Sparkles, Target, Timer, Wallet } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { BrandDial } from "@/components/auth/auth-art";
import { isSupabaseConfigured } from "@/lib/env";

const MODULES = [
  { icon: ListTodo, name: "Tasks", text: "Type “Essay fri !high #school” and the date, priority and list fill themselves in." },
  { icon: CalendarDays, name: "Calendar", text: "Month, week and day views with repeating events, plus your tasks and deadlines on top." },
  { icon: Flame, name: "Habits", text: "Daily targets, streaks that respect your days off, and a half-year heatmap." },
  { icon: NotebookPen, name: "Notes", text: "Rich text with checklists and headings that saves as you type." },
  { icon: GraduationCap, name: "Study planner", text: "Subjects, homework and exams, a week plan, and study time per subject." },
  { icon: Wallet, name: "Expenses", text: "Spending by day and category, budgets that warn you early, CSV export." },
  { icon: Timer, name: "Focus timer", text: "Pomodoro sessions that keep time across pages and log themselves." },
  { icon: Target, name: "Goals", text: "Milestones or numbers, with tasks and habits linked to each goal." },
  { icon: Sparkles, name: "Assistant", text: "Asks your real data before answering, and adds things when you ask." },
  { icon: Search, name: "Search", text: "One search box for every task, note, event, deadline and transaction." },
];

function SetupNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6 py-16">
      <Logo />
      <h1 className="font-display text-3xl font-semibold tracking-[-0.02em]">Almost there: connect Supabase</h1>
      <p className="text-sm leading-relaxed text-ink-2">
        LIFEOS needs a Supabase project for sign-in and storage. Create <code className="rounded bg-surface-2 px-1.5 py-0.5">.env.local</code> in the project
        folder with these two lines, then restart <code className="rounded bg-surface-2 px-1.5 py-0.5">npm run dev</code>:
      </p>
      <pre className="overflow-x-auto rounded-[14px] border border-line bg-surface p-4 text-[13px] leading-relaxed">
        {`NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`}
      </pre>
      <p className="text-sm text-ink-2">The full walkthrough, including the database setup, is in docs/SETUP.md.</p>
    </main>
  );
}

export default function Home() {
  if (!isSupabaseConfigured) return <SetupNotice />;
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className="inline-flex h-10 items-center rounded-control px-4 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
            Sign in
          </Link>
          <Link href="/signup" className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-ink hover:bg-accent-hover">
            Create account
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        <section className="grid items-center gap-10 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-20">
          <div>
            <h1 className="max-w-xl font-display text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[64px]">
              Everything you have to do, on one dial.
            </h1>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-2">
              LIFEOS keeps tasks, calendar, habits, notes, study plans, money, focus and goals together, with an assistant that can plan your day and add things for you.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="inline-flex h-12 items-center rounded-[12px] bg-accent px-6 text-[15px] font-semibold text-accent-ink shadow-soft hover:bg-accent-hover">
                Create your free account
              </Link>
              <Link href="/login" className="inline-flex h-12 items-center rounded-[12px] border border-line bg-surface px-6 text-[15px] font-medium hover:bg-surface-2">
                Sign in
              </Link>
            </div>
          </div>
          <div className="mx-auto w-full max-w-[460px]">
            <BrandDial />
          </div>
        </section>

        <section className="border-t border-line py-14" aria-label="What is inside">
          <h2 className="max-w-md font-display text-[28px] font-semibold leading-tight tracking-[-0.02em]">Ten tools that know about each other</h2>
          <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {MODULES.map((m) => (
              <li key={m.name} className="flex gap-4">
                <m.icon className="mt-0.5 size-5 shrink-0 text-accent" strokeWidth={2} />
                <div>
                  <h3 className="text-[15px] font-semibold">{m.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{m.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="mb-16 flex flex-col gap-4 rounded-panel border border-line bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
          <Lock className="size-6 shrink-0 text-accent" />
          <p className="flex-1 text-sm leading-relaxed text-ink-2">
            Private by design. Every row in the database is locked to your account with Postgres row level security, and you can export or delete everything from Settings.
          </p>
          <Link href="/signup" className="inline-flex h-10 shrink-0 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-ink hover:bg-accent-hover">
            Get started
          </Link>
        </section>
      </main>
    </div>
  );
}
