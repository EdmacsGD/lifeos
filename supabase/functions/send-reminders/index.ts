// Sends LIFEOS reminder emails. pg_cron calls this every 5 minutes (see docs/SETUP.md).
// Secrets: RESEND_API_KEY (required), RESEND_FROM and APP_URL (optional).
import { buildEmail, groupByUser, type ReminderRow } from "./email.ts";

const APP_URL = Deno.env.get("APP_URL") ?? "https://lifeos-snowy-five.vercel.app";
const FROM = Deno.env.get("RESEND_FROM") ?? "LIFEOS <onboarding@resend.dev>";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function secretKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const k = JSON.parse(keys).default;
      if (k) return k;
    } catch {
      // fall through to the legacy key
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

async function rpc(name: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: secretKey(), "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const token = req.headers.get("x-reminder-token");
  if (!token) return json({ error: "Unauthorized" }, 401);
  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return json({ error: "Not configured" }, 503);

  const claim = await rpc("claim_due_reminders", { p_token: token });
  if (!claim.ok) {
    const err = await claim.json().catch(() => ({}));
    if (err?.code === "28000") return json({ error: "Unauthorized" }, 401);
    console.error("claim failed", claim.status, err?.message);
    return json({ error: "Could not read reminders" }, 502);
  }
  const rows = (await claim.json()) as ReminderRow[];
  const now = new Date();
  let sent = 0;
  let failed = 0;

  for (const group of groupByUser(rows)) {
    const mail = buildEmail(group, now, APP_URL);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
    }).catch(() => null);

    if (res?.ok) {
      sent++;
      continue;
    }
    failed++;
    const status = res?.status ?? 0;
    const detail = res ? await res.text().catch(() => "") : "network error";
    // Log the user id, never the address.
    console.error("send failed", group[0].user_id, status, detail.slice(0, 300));
    // Temporary problems (rate limit, outage): free the reminders so the next run
    // retries while they are still due. Other errors (bad address, a sender that is
    // not allowed) would fail every time, so those stay marked as handled.
    if (status === 0 || status === 429 || status >= 500) {
      await rpc("release_reminders", { p_token: token, p_user: group[0].user_id, p_refs: group.map((r) => r.ref) });
    }
  }

  return json({ due: rows.length, sent, failed });
});
