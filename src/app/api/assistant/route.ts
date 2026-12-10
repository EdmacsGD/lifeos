import {
  APICallError,
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  validateUIMessages,
  type UIMessage,
} from "ai";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { dailyLimit, getAiConfig, isAllowedEmail } from "@/lib/ai/config";
import { buildInstructions } from "@/lib/ai/prompt";
import { buildTools } from "@/lib/ai/tools";
import type { Json, UserSettings } from "@/lib/database.types";
import { dateKeyInZone } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const MAX_TEXT = 4000;
const HISTORY = 40;

const bodySchema = z.object({
  id: z.string().uuid(),
  message: z.looseObject({
    id: z.string().min(1).max(100),
    role: z.literal("user"),
    parts: z.array(z.looseObject({ type: z.string() })).min(1).max(20),
  }),
  timeZone: z.string().max(64).optional(),
});

function fail(status: number, error: string, code?: string) {
  return NextResponse.json({ error, code }, { status });
}

function validZone(tz: string | null | undefined) {
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/** Keeps the last messages and makes sure the history starts with a user message. */
function trimHistory(messages: UIMessage[]) {
  let start = Math.max(0, messages.length - HISTORY);
  while (start < messages.length && messages[start].role !== "user") start++;
  return messages.slice(start);
}

function friendlyError(error: unknown, modelId: string) {
  console.error("[assistant]", error);
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 401 || error.statusCode === 403) return "The AI provider rejected the API key. Check the key in the server settings.";
    if (error.statusCode === 404) return `The model "${modelId}" was not found. Check AI_MODEL.`;
    if (error.statusCode === 429) return "The AI provider is limiting requests right now. Wait a minute and try again.";
    if (error.statusCode && error.statusCode >= 500) return "The AI provider is having problems. Try again shortly.";
  }
  return "The assistant could not finish that answer. Try again.";
}

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  return { supabase, userId: claims?.sub as string | undefined, email: typeof claims?.email === "string" ? claims.email : "" };
}

/** Status for the assistant screen: is a provider configured? */
export async function GET() {
  const { userId } = await requireUser();
  if (!userId) return fail(401, "Sign in to use the assistant.");
  const config = getAiConfig();
  return NextResponse.json(
    config.ok ? { configured: true, provider: config.provider, model: config.modelId, dailyLimit: dailyLimit() } : { configured: false, reason: config.reason },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const { supabase, userId, email } = await requireUser();
  if (!userId) return fail(401, "Your session expired. Sign in again.");

  const config = getAiConfig();
  if (!config.ok) return fail(503, config.reason, "not_configured");
  if (!isAllowedEmail(email)) return fail(403, "The assistant is not enabled for this account.");

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return fail(400, "The request was not understood. Reload the page and try again.");
  }
  const text = body.message.parts
    .filter((p) => p.type === "text")
    .map((p) => String((p as { text?: unknown }).text ?? ""))
    .join("\n")
    .trim();
  if (!text) return fail(400, "Type a message first.");
  if (text.length > MAX_TEXT) return fail(413, `Keep messages under ${MAX_TEXT} characters.`);

  const { data: settingsRow, error: settingsError } = await supabase.from("user_settings").select("*").single();
  if (settingsError || !settingsRow) return fail(500, "Your settings could not be loaded. Reload and try again.");
  const settings = settingsRow as UserSettings;
  const timeZone = validZone(body.timeZone) ?? validZone(settings.time_zone) ?? "UTC";
  const today = dateKeyInZone(new Date(), timeZone);

  const { data: remaining, error: quotaError } = await supabase.rpc("consume_ai_request", { p_daily_limit: dailyLimit() });
  if (quotaError) return fail(500, "Could not check your daily limit. Try again.");
  if (remaining === -1) return fail(429, `You have used today's ${dailyLimit()} assistant messages. The limit resets at midnight UTC.`, "quota");

  // Create the conversation on its first message, otherwise move it to the top of the list.
  const { data: existing } = await supabase.from("ai_conversations").select("id").eq("id", body.id).maybeSingle();
  if (existing) {
    await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", body.id);
  } else {
    const title = text.replace(/\s+/g, " ").slice(0, 60) + (text.length > 60 ? "..." : "");
    const { error } = await supabase.from("ai_conversations").insert({ id: body.id, title });
    if (error) return fail(500, "Could not start the conversation. Try again.");
  }

  const { data: rows } = await supabase.from("ai_messages").select("id,seq,message").eq("conversation_id", body.id).order("seq").limit(400);
  let history = rows ?? [];
  // A resent message (Try again) replaces itself and everything after it.
  const resent = history.findIndex((r) => r.id === body.message.id);
  if (resent >= 0) {
    await supabase.from("ai_messages").delete().eq("conversation_id", body.id).gte("seq", history[resent].seq);
    history = history.slice(0, resent);
  }
  const previous = history.map((r) => r.message as unknown as UIMessage);
  const knownIds = new Set(history.map((r) => r.id));

  const displayName = settings.display_name || email.split("@")[0] || "";
  const tools = buildTools({ sb: supabase, tz: timeZone, today, settings });

  let messages: UIMessage[];
  try {
    messages = await validateUIMessages({ messages: [...previous, body.message as unknown as UIMessage], tools });
  } catch (error) {
    // Stored history no longer matches the current tools: continue with just the new message.
    console.warn("[assistant] history validation failed", error);
    messages = await validateUIMessages({ messages: [body.message as unknown as UIMessage], tools });
  }

  const result = streamText({
    model: config.model,
    instructions: buildInstructions(settings, timeZone, today, displayName),
    messages: await convertToModelMessages(trimHistory(messages)),
    tools,
    stopWhen: isStepCount(8),
    maxRetries: 1,
  });
  // Keep generating (and saving) even if the user closes the tab mid-answer.
  result.consumeStream();

  let finishSave: () => void = () => {};
  const saved = new Promise<void>((resolve) => (finishSave = resolve));
  after(() => Promise.race([saved, new Promise<void>((r) => setTimeout(r, 55_000))]));

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      originalMessages: messages,
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      onError: (error) => friendlyError(error, config.modelId),
      onEnd: async ({ messages: all }) => {
        try {
          const last = all[all.length - 1];
          const toSave = all.filter((m) => !knownIds.has(m.id) || m.id === last?.id);
          if (toSave.length > 0) {
            const { error } = await supabase.from("ai_messages").upsert(
              toSave.map((m) => ({ conversation_id: body.id, id: m.id, role: m.role, message: m as unknown as Json })),
              { onConflict: "conversation_id,id" },
            );
            if (error) console.error("[assistant] could not save messages", error);
          }
        } finally {
          finishSave();
        }
      },
    }),
  });
}
