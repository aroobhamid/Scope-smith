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

/**
 * One model call through the LiteLLM gateway. Never leaks provider errors to the browser.
 * If the model rejects the usual sampling parameters (HTTP 400), retries once with the
 * newer `max_completion_tokens` parameter and no temperature.
 */
export async function ask(system: string, user: string, opts: LlmOpts = {}): Promise<string> {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  const model = process.env.LITELLM_MODEL!;
  const max = opts.maxTokens ?? 1800;
  const reqOpts = { timeout: 55_000, signal: opts.signal };
  try {
    try {
      const res = await client().chat.completions.create(
        { model, messages, max_tokens: max, temperature: 0.2 },
        reqOpts,
      );
      return res.choices[0]?.message?.content ?? "";
    } catch (err) {
      if (err instanceof OpenAI.APIError && err.status === 400 && !opts.signal?.aborted) {
        const res = await client().chat.completions.create(
          { model, messages, max_completion_tokens: max },
          reqOpts,
        );
        return res.choices[0]?.message?.content ?? "";
      }
      throw err;
    }
  } catch (err) {
    if (opts.signal?.aborted) throw new Error("Assessment cancelled.");
    console.error("LLM call failed", err);
    throw new Error("The AI gateway call failed. Check the server logs.");
  }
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

/** Calls the model and validates the reply with a zod schema. One repair attempt, then null. */
export async function askJson<S extends z.ZodType>(
  system: string,
  user: string,
  schema: S,
  opts: LlmOpts = {},
): Promise<z.output<S> | null> {
  const sys = system + "\nReply with a single JSON object only. No prose, no code fences.";
  let note = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await ask(sys, user + note, opts);
    const obj = parseJson<unknown>(reply);
    if (obj === null) {
      note = "\n\nYour previous reply was not valid JSON. Return only the JSON object.";
      continue;
    }
    const r = schema.safeParse(obj);
    if (r.success) return r.data;
    note = `\n\nYour previous reply did not match the required shape (${r.error.issues[0]?.message ?? "invalid"}). Return only a corrected JSON object.`;
  }
  return null;
}
