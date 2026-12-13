"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Download, KeyRound, LogOut, ShieldAlert, Timer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { useSettings, useUpdateSettings, useUser } from "@/components/app/session";
import { Switch } from "@/components/ui/switch";
import { ThemeSegmented } from "@/components/app/theme-toggle";
import { exportCsv } from "@/components/expenses/expenses-screen";
import { useSignOut } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, nativeSelectClass } from "@/components/ui/input";
import { Page, PageHeader } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { authErrorMessage } from "@/lib/auth-errors";
import type { AccentName, Database, ExpenseCategory, Transaction } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { CURRENCIES } from "@/lib/money";
import { fetchAllRows } from "@/lib/paginate";
import { getSupabase } from "@/lib/supabase/client";
import { cn, downloadFile } from "@/lib/utils";
import { useTimer } from "@/stores/timer";

const ACCENTS: { id: AccentName; label: string; light: string; dark: string }[] = [
  { id: "cobalt", label: "Cobalt", light: "#3155f5", dark: "#7088ff" },
  { id: "jade", label: "Jade", light: "#0f9474", dark: "#35d3a6" },
  { id: "coral", label: "Coral", light: "#e0483c", dark: "#ff7a6e" },
  { id: "saffron", label: "Saffron", light: "#c98400", dark: "#ffc145" },
  { id: "orchid", label: "Orchid", light: "#9c46d8", dark: "#c88cff" },
  { id: "graphite", label: "Graphite", light: "#3d4554", dark: "#c7cdd8" },
];

type TableName = keyof Database["public"]["Tables"];
const EXPORT_TABLES: TableName[] = [
  "user_settings", "task_lists", "tasks", "events", "habits", "habit_logs", "notes", "subjects", "study_items", "study_sessions",
  "focus_sessions", "expense_categories", "transactions", "goals", "goal_milestones", "goal_entries", "ai_conversations", "ai_messages",
];

function Row({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {description ? <p className="mt-0.5 text-[13px] text-ink-3">{description}</p> : null}
      </div>
      <div className="shrink-0 sm:max-w-[60%]">{children}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel px-4 sm:px-5" aria-label={title}>
      <h2 className="border-b border-line py-3.5 text-[15px] font-semibold">{title}</h2>
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

export function SettingsScreen() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const { email } = useUser();
  const { signOut, pending: signingOut } = useSignOut();
  const [name, setName] = useState(settings.display_name);
  const [exporting, setExporting] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [settings.time_zone];
    }
  }, [settings.time_zone]);

  const exportAll = async () => {
    setExporting(true);
    try {
      const sb = getSupabase();
      const data: Record<string, unknown[]> = {};
      for (const table of EXPORT_TABLES) {
        data[table] = await fetchAllRows((a, b) => sb.from(table).select("*").range(a, b));
      }
      const stamp = new Date().toISOString().slice(0, 10);
      downloadFile(`lifeos-export-${stamp}.json`, JSON.stringify({ exported_at: new Date().toISOString(), version: 1, data }, null, 2), "application/json");
      toast.success("Export downloaded");
    } catch (error) {
      toast.error(errorMessage(error, "The export failed. Try again."));
    } finally {
      setExporting(false);
    }
  };

  const exportTransactions = async () => {
    try {
      const sb = getSupabase();
      const txs = await fetchAllRows<Transaction>((a, b) => sb.from("transactions").select("*").order("occurred_on").range(a, b));
      const cats = await fetchAllRows<ExpenseCategory>((a, b) => sb.from("expense_categories").select("*").range(a, b));
      exportCsv(txs, cats, settings.currency, "lifeos-transactions");
    } catch (error) {
      toast.error(errorMessage(error, "The export failed. Try again."));
    }
  };

  const durationField = (key: "focus_minutes" | "short_break_minutes" | "long_break_minutes", label: string, max: number) => (
    <label className="flex flex-col gap-1 text-[12px] text-ink-3">
      {label}
      <Input
        type="number"
        min={1}
        max={max}
        defaultValue={settings[key]}
        className="w-20"
        onBlur={(e) => {
          const v = Math.round(Number(e.target.value));
          if (Number.isFinite(v) && v >= 1 && v <= max) {
            if (v !== settings[key]) update.mutate({ [key]: v });
          } else e.target.value = String(settings[key]);
        }}
      />
    </label>
  );

  return (
    <Page>
      <PageHeader title="Settings" description={email} />
      <div className="space-y-5">
        <Group title="Profile">
          <Row title="Name" description="Shown in greetings and used by the assistant.">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim() !== settings.display_name) update.mutate({ display_name: name.trim().slice(0, 80) }, { onSuccess: () => toast.success("Name saved") });
              }}
            >
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Name" className="w-56" />
              <Button type="submit" variant="secondary" disabled={name.trim() === settings.display_name}>
                Save
              </Button>
            </form>
          </Row>
        </Group>

        <Group title="Appearance">
          <Row title="Theme">
            <ThemeSegmented />
          </Row>
          <Row title="Accent color" description="Used for buttons, highlights and charts.">
            <div role="radiogroup" aria-label="Accent color" className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.accent === a.id}
                  aria-label={a.label}
                  title={a.label}
                  onClick={() => update.mutate({ accent: a.id })}
                  className={cn(
                    "relative inline-flex size-9 items-center justify-center rounded-full transition-transform hover:scale-110",
                    settings.accent === a.id && "ring-2 ring-offset-2 ring-offset-surface",
                  )}
                  style={{ background: `light-dark(${a.light}, ${a.dark})`, ["--tw-ring-color" as string]: `light-dark(${a.light}, ${a.dark})` }}
                >
                  {settings.accent === a.id ? <Check className="size-4 text-accent-ink" strokeWidth={3} /> : null}
                </button>
              ))}
            </div>
          </Row>
        </Group>

        <Group title="Reminders">
          <Row
            title="Email reminders"
            description={
              <>
                Sent to {email}. Tasks with a time and calendar events get one before they start, and at 08:00 you get a list of
                today&apos;s tasks that have no time.
              </>
            }
          >
            <Switch
              aria-label="Email reminders"
              checked={settings.reminder_emails}
              onCheckedChange={(on) =>
                update.mutate({ reminder_emails: on }, { onSuccess: () => toast.success(on ? "Email reminders on" : "Email reminders off") })
              }
            />
          </Row>
          {settings.reminder_emails ? (
            <Row title="How long before" description="Emails are checked every 5 minutes, so one can come up to 5 minutes later.">
              <Segmented
                aria-label="How long before"
                value={String(settings.reminder_minutes) as "30" | "60" | "120"}
                onChange={(v) => update.mutate({ reminder_minutes: Number(v) as 30 | 60 | 120 })}
                options={[
                  { value: "30", label: "30 min" },
                  { value: "60", label: "1 hour" },
                  { value: "120", label: "2 hours" },
                ]}
              />
            </Row>
          ) : null}
        </Group>

        <Group title="Region">
          <Row title="Time zone" description="Decides what counts as today, also for the assistant.">
            <select
              aria-label="Time zone"
              value={settings.time_zone}
              onChange={(e) => update.mutate({ time_zone: e.target.value })}
              className={cn(nativeSelectClass, "w-64")}
            >
              {(zones.includes(settings.time_zone) ? zones : [settings.time_zone, ...zones]).map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Currency">
            <select aria-label="Currency" value={settings.currency} onChange={(e) => update.mutate({ currency: e.target.value })} className={cn(nativeSelectClass, "w-64")}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}, {c.name}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Week starts on">
            <Segmented
              aria-label="Week starts on"
              value={String(settings.week_starts_on) as "0" | "1"}
              onChange={(v) => update.mutate({ week_starts_on: Number(v) as 0 | 1 })}
              options={[
                { value: "1", label: "Monday" },
                { value: "0", label: "Sunday" },
              ]}
            />
          </Row>
        </Group>

        <Group title="Focus timer">
          <Row title="Lengths in minutes" description={<>More options (auto-start, sound, notifications) are on the <Link href="/focus" className="text-accent hover:underline">Focus</Link> page.</>}>
            <div className="flex gap-2">
              {durationField("focus_minutes", "Focus", 180)}
              {durationField("short_break_minutes", "Short", 60)}
              {durationField("long_break_minutes", "Long", 90)}
            </div>
          </Row>
          <Row title="Daily focus goal" description="Minutes of focus you aim for each day.">
            <Input
              type="number"
              min={0}
              max={1440}
              defaultValue={settings.daily_focus_goal_minutes}
              aria-label="Daily focus goal in minutes"
              className="w-24"
              onBlur={(e) => {
                const v = Math.round(Number(e.target.value));
                if (Number.isFinite(v) && v >= 0 && v <= 1440 && v !== settings.daily_focus_goal_minutes) update.mutate({ daily_focus_goal_minutes: v });
              }}
            />
          </Row>
          <Row title="Timer sound">
            <TimerSoundToggle />
          </Row>
        </Group>

        <Group title="Your data">
          <Row title="Export everything" description="All your tasks, events, notes, habits and more as one JSON file.">
            <Button variant="secondary" onClick={exportAll} loading={exporting}>
              <Download /> Download JSON
            </Button>
          </Row>
          <Row title="Export transactions" description="Every expense and income as a spreadsheet (CSV).">
            <Button variant="secondary" onClick={exportTransactions}>
              <Download /> Download CSV
            </Button>
          </Row>
        </Group>

        <Group title="Account">
          <Row title="Password">
            <Button variant="secondary" onClick={() => setPasswordOpen(true)}>
              <KeyRound /> Change password
            </Button>
          </Row>
          <Row title="Sign out" description="Signs out on this device.">
            <Button variant="secondary" onClick={signOut} loading={signingOut}>
              <LogOut /> Sign out
            </Button>
          </Row>
          <Row title="Delete account" description="Permanently deletes your account and everything in it. This cannot be undone.">
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              <ShieldAlert /> Delete account
            </Button>
          </Row>
        </Group>
      </div>
      <PasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
      <DeleteAccountDialog open={deleteOpen} onOpenChange={setDeleteOpen} />
    </Page>
  );
}

function TimerSoundToggle() {
  const soundOn = useTimer((s) => s.soundOn);
  const setSound = useTimer((s) => s.setSound);
  return (
    <Segmented
      aria-label="Timer sound"
      value={soundOn ? "on" : "off"}
      onChange={(v) => setSound(v === "on")}
      options={[
        { value: "on", label: "On", icon: <Timer /> },
        { value: "off", label: "Off" },
      ]}
    />
  );
}

function PasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The passwords do not match.");
    setPending(true);
    const { error } = await getSupabase().auth.updateUser({ password });
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    toast.success("Password changed");
    setPassword("");
    setConfirm("");
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogContent
          title="Change password"
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" form="password-form" loading={pending}>
                Change password
              </Button>
            </>
          }
        >
          <form id="password-form" onSubmit={submit} className="space-y-4" noValidate>
            <Field label="New password" error={error}>
              <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
            </Field>
            <Field label="Repeat new password">
              <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function DeleteAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  const remove = async () => {
    setPending(true);
    const sb = getSupabase();
    const { error } = await sb.rpc("delete_my_account");
    if (error) {
      setPending(false);
      toast.error(errorMessage(error, "The account could not be deleted. Try again."));
      return;
    }
    useTimer.getState().reset();
    try {
      localStorage.removeItem("lifeos-timer");
    } catch {}
    // The session belongs to a user that no longer exists, so end it locally.
    await sb.auth.signOut({ scope: "local" });
    qc.clear();
    router.replace("/");
    router.refresh();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      {open ? (
        <DialogContent
          title="Delete your account?"
          description="Every task, event, note, habit, transaction and goal is deleted for good. Export your data first if you want a copy."
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
                Cancel
              </Button>
              <Button variant="danger" disabled={text !== "DELETE"} loading={pending} onClick={remove}>
                Delete everything
              </Button>
            </>
          }
        >
          <Field label='Type DELETE to confirm'>
            <Input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoFocus aria-label="Type DELETE to confirm" />
          </Field>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
