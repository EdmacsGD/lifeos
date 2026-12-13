// Builds the reminder emails. Plain TypeScript with no Deno or Node APIs, so the
// Next.js unit tests can import it too.

export type ReminderRow = {
  user_id: string;
  email: string;
  time_zone: string;
  kind: "task" | "event" | "morning";
  ref: string;
  title: string | null;
  due_at: string;
  items: string[] | null;
};

export type ReminderEmail = { to: string; subject: string; html: string; text: string };

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function clock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/** "in 1 h 5 min", "in 45 min", "now". */
export function timeUntil(iso: string, now: Date): string {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return "now";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `in ${m} min`;
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} min`;
}

/** Turns one user's due reminders into a single email. */
export function buildEmail(rows: ReminderRow[], now: Date, appUrl: string): ReminderEmail {
  if (rows.length === 0) throw new Error("No reminders to send");
  const { email, time_zone: tz } = rows[0];
  const timed = rows.filter((r) => r.kind !== "morning");
  const morning = rows.find((r) => r.kind === "morning");
  const todo = morning?.items ?? [];

  const lines = timed.map((r) => ({
    title: r.title ?? "Untitled",
    when: `${clock(r.due_at, tz)} (${timeUntil(r.due_at, now)})`,
    kind: r.kind === "event" ? "Event" : "Task",
  }));

  let subject: string;
  if (lines.length === 1 && todo.length === 0) {
    subject = `Reminder: ${lines[0].title} at ${clock(timed[0].due_at, tz)}`;
  } else if (lines.length > 0) {
    subject = `Reminder: ${lines.length + (todo.length ? 1 : 0)} things coming up`;
  } else {
    subject = todo.length === 1 ? `Today: ${todo[0]}` : `Today: ${todo.length} tasks to do`;
  }
  subject = subject.length > 140 ? `${subject.slice(0, 137)}...` : subject;

  const text = [
    ...lines.map((l) => `${l.kind}: ${l.title}, ${l.when}`),
    ...(todo.length ? [`${lines.length ? "\n" : ""}Due today:`, ...todo.map((t) => `- ${t}`)] : []),
    "",
    `Open LIFEOS: ${appUrl}`,
    "You get this email because reminders are on in LIFEOS Settings.",
  ].join("\n");

  const row = (title: string, meta: string) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #e6e8ee"><div style="font-size:15px;font-weight:600;color:#14161c">${escapeHtml(title)}</div><div style="font-size:13px;color:#5b6170;margin-top:2px">${escapeHtml(meta)}</div></td></tr>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:480px;margin:0 auto;padding:24px 16px">
<div style="background:#ffffff;border-radius:14px;padding:22px 22px 18px">
<div style="font-size:13px;font-weight:600;color:#3e63dd;margin-bottom:6px">LIFEOS reminder</div>
${lines.length ? `<table role="presentation" width="100%" style="border-collapse:collapse">${lines.map((l) => row(l.title, `${l.kind}, ${l.when}`)).join("")}</table>` : ""}
${todo.length ? `<div style="font-size:14px;font-weight:600;color:#14161c;margin:${lines.length ? "18px" : "0"} 0 6px">Due today</div><ul style="margin:0;padding-left:18px;color:#14161c;font-size:14px;line-height:1.6">${todo.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>` : ""}
<a href="${escapeHtml(appUrl)}" style="display:inline-block;margin-top:18px;background:#3e63dd;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 16px;border-radius:999px">Open LIFEOS</a>
</div>
<p style="font-size:12px;color:#8a90a0;text-align:center;margin:14px 0 0">You get this email because reminders are on in LIFEOS Settings.</p>
</div></body></html>`;

  return { to: email, subject, html, text };
}

/** Groups rows by user so each person gets one email per run. */
export function groupByUser(rows: ReminderRow[]): ReminderRow[][] {
  const map = new Map<string, ReminderRow[]>();
  for (const r of rows) map.set(r.user_id, [...(map.get(r.user_id) ?? []), r]);
  return [...map.values()];
}
