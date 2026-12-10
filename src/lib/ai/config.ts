import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

export type AiProvider = "anthropic" | "openai" | "google" | "openai-compatible";

export type AiConfig =
  | { ok: true; provider: AiProvider; modelId: string; model: LanguageModel }
  | { ok: false; reason: string };

const DEFAULT_MODELS: Partial<Record<AiProvider, string>> = {
  // Fast and inexpensive, and good at tool use. Set AI_MODEL to use another one.
  anthropic: "claude-haiku-5-5",
};

function detectProvider(): AiProvider | null {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) return "google";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.AI_BASE_URL) return "openai-compatible";
  return null;
}

/** Reads the AI settings from environment variables. Nothing here reaches the browser. */
export function getAiConfig(): AiConfig {
  const provider = (process.env.AI_PROVIDER?.trim() as AiProvider | undefined) || detectProvider();
  if (!provider) {
    return { ok: false, reason: "No AI provider is configured. Set ANTHROPIC_API_KEY (or another provider) in the server environment." };
  }
  const modelId = process.env.AI_MODEL?.trim() || DEFAULT_MODELS[provider];
  if (!modelId) return { ok: false, reason: `Set AI_MODEL to a model name for the ${provider} provider.` };

  switch (provider) {
    case "anthropic": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) return { ok: false, reason: "ANTHROPIC_API_KEY is missing." };
      return { ok: true, provider, modelId, model: createAnthropic({ apiKey })(modelId) };
    }
    case "openai": {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) return { ok: false, reason: "OPENAI_API_KEY is missing." };
      return { ok: true, provider, modelId, model: createOpenAI({ apiKey })(modelId) };
    }
    case "google": {
      const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!apiKey) return { ok: false, reason: "GOOGLE_GENERATIVE_AI_API_KEY is missing." };
      return { ok: true, provider, modelId, model: createGoogle({ apiKey })(modelId) };
    }
    case "openai-compatible": {
      const baseURL = process.env.AI_BASE_URL;
      if (!baseURL) return { ok: false, reason: "AI_BASE_URL is missing for the openai-compatible provider." };
      const provider_ = createOpenAICompatible({ name: "custom", baseURL, apiKey: process.env.AI_API_KEY || undefined });
      return { ok: true, provider, modelId, model: provider_.chatModel(modelId) };
    }
    default:
      return { ok: false, reason: `Unknown AI_PROVIDER "${provider as string}". Use anthropic, openai, google or openai-compatible.` };
  }
}

/** Requests per user per day (protects the API key from runaway costs). */
export function dailyLimit() {
  const n = Number(process.env.AI_DAILY_LIMIT ?? 50);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 50;
}

/** Optional comma-separated list of emails allowed to use the assistant. Empty means everyone. */
export function isAllowedEmail(email: string) {
  const list = (process.env.AI_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length === 0 || list.includes(email.toLowerCase());
}
