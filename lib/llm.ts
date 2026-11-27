import OpenAI from "openai";
import type { z } from "zod";

let cached: OpenAI | null = null;

function client(): OpenAI {
  if (!cached) {
    cached = new OpenAI({
      apiKey: process.env.LITELLM_API_KEY,
      baseURL: process.env.LITELLM_BASE_URL,
      maxRetries: 1,
    });
  }
  return cached;
}

export function llmConfigured(): boolean {
  return Boolean(
    process.env.LITELLM_API_KEY && process.env.LITELLM_BASE_URL && process.env.LITELLM_MODEL,
  );
}

export type LlmOpts = { maxTokens?: number; signal?: AbortSignal };
export type LlmResult = { text: string; truncated: boolean };

/** Hard ceiling for any single reply, so a retry can never run away with the budget. */
export const MAX_TOKENS_CAP = 8000;

/**
 * One model call through the LiteLLM gateway. Never leaks provider errors to the browser.
 * Reports whether the reply was cut off by the token limit (finish_reason "length").
 * If the model rejects the usual sampling parameters (HTTP 400), retries once with the
 * newer `max_completion_tokens` parameter and no temperature.
 */
export async function askMeta(system: string, user: string, opts: LlmOpts = {}): Promise<LlmResult> {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  const model = process.env.LITELLM_MODEL!;
  const max = Math.min(opts.maxTokens ?? 1800, MAX_TOKENS_CAP);
  const reqOpts = { timeout: 90_000, signal: opts.signal };
  const toResult = (res: OpenAI.Chat.ChatCompletion): LlmResult => ({
    text: res.choices[0]?.message?.content ?? "",
    truncated: res.choices[0]?.finish_reason === "length",
  });
  try {
    try {
      return toResult(
        await client().chat.completions.create({ model, messages, max_tokens: max, temperature: 0.2 }, reqOpts),
      );
    } catch (err) {
      if (err instanceof OpenAI.APIError && err.status === 400 && !opts.signal?.aborted) {
        return toResult(
          await client().chat.completions.create({ model, messages, max_completion_tokens: max }, reqOpts),
        );
      }
      throw err;
    }
  } catch (err) {
    if (opts.signal?.aborted) throw new Error("Assessment cancelled.");
    console.error("LLM call failed", err);
    throw new Error("The AI gateway call failed. Check the server logs.");
  }
}

/**
 * Plain-text call. If the reply is cut off, retries once with a bigger budget; if it is
 * still cut off, throws so the caller can fall back instead of showing half a document.
 */
export async function ask(system: string, user: string, opts: LlmOpts = {}): Promise<string> {
  const base = opts.maxTokens ?? 1800;
  let r = await askMeta(system, user, opts);
  if (r.truncated && base < MAX_TOKENS_CAP) {
    r = await askMeta(system, user, { ...opts, maxTokens: Math.min(base * 2, MAX_TOKENS_CAP) });
  }
  if (r.truncated) throw new Error("The AI reply was cut off by the token limit.");
  return r.text;
}

/** Extracts the first JSON object from a model reply, tolerating code fences and chatter. */
export function parseJson<T>(text: string): T | null {
  const cleaned = text.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/**
 * Calls the model and validates the reply with a zod schema. One repair attempt, then null.
 * A reply that was cut off by the token limit is retried with double the budget (up to the cap).
 */
export async function askJson<S extends z.ZodType>(
  system: string,
  user: string,
  schema: S,
  opts: LlmOpts = {},
): Promise<z.output<S> | null> {
  const sys = system + "\nReply with a single JSON object only. No prose, no code fences.";
  let max = opts.maxTokens ?? 1800;
  let note = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const { text, truncated } = await askMeta(sys, user + note, { ...opts, maxTokens: max });
    const obj = parseJson<unknown>(text);
    if (obj !== null) {
      const r = schema.safeParse(obj);
      if (r.success) return r.data;
      note = `\n\nYour previous reply did not match the required shape (${r.error.issues[0]?.message ?? "invalid"}). Return only a corrected JSON object.`;
    } else if (truncated) {
      max = Math.min(max * 2, MAX_TOKENS_CAP);
      note = "\n\nYour previous reply was cut off before it finished. Return the complete JSON object, and keep the text fields short.";
    } else {
      note = "\n\nYour previous reply was not valid JSON. Return only the JSON object.";
    }
  }
  return null;
}
