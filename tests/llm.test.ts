import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ask, askJson } from "@/lib/llm";

// The OpenAI SDK talks to the gateway over fetch. We stub fetch, so these tests need no key and no network.
process.env.LITELLM_API_KEY = "sk-test-not-real";
process.env.LITELLM_BASE_URL = "http://gateway.test/v1";
process.env.LITELLM_MODEL = "test-model";

type Body = Record<string, unknown>;
let handler: (body: Body) => Response;
const calls: Body[] = [];

const completion = (content: string, finish: "stop" | "length" = "stop") =>
  new Response(
    JSON.stringify({
      id: "x",
      object: "chat.completion",
      created: 0,
      model: "test-model",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finish }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

beforeAll(() => {
  vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Body;
    calls.push(body);
    return handler(body);
  });
});
beforeEach(() => {
  calls.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const Schema = z.object({ summary: z.string() });

describe("LLM layer", () => {
  it("askJson retries a cut-off reply with double the token budget", async () => {
    let n = 0;
    handler = () => (++n === 1 ? completion('{"summary":"abc', "length") : completion('{"summary":"done"}'));
    const out = await askJson("sys", "user", Schema, { maxTokens: 1000 });
    expect(out).toEqual({ summary: "done" });
    expect(calls).toHaveLength(2);
    expect(calls[0].max_tokens).toBe(1000);
    expect(calls[1].max_tokens).toBe(2000);
  });

  it("askJson gives up (returns null) after two bad replies and never loops further", async () => {
    handler = () => completion("not json at all");
    expect(await askJson("sys", "user", Schema)).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("never asks for more than the hard token cap", async () => {
    handler = () => completion('{"summary":"x', "length");
    await askJson("sys", "user", Schema, { maxTokens: 7000 });
    expect(Math.max(...calls.map((c) => Number(c.max_tokens)))).toBeLessThanOrEqual(8000);
  });

  it("ask retries a cut-off reply once, then throws instead of returning half a document", async () => {
    handler = () => completion("# Proposal\n\nHalf a doc", "length");
    await expect(ask("sys", "user", { maxTokens: 100 })).rejects.toThrow(/cut off/);
    expect(calls).toHaveLength(2);
    expect(calls[1].max_tokens).toBe(200);
  });

  it("ask returns the text when the reply is complete", async () => {
    handler = () => completion("All good");
    expect(await ask("sys", "user")).toBe("All good");
  });

  it("falls back to max_completion_tokens when the model rejects the usual parameters", async () => {
    handler = (body) =>
      "max_tokens" in body
        ? new Response(JSON.stringify({ error: { message: "Unsupported parameter: max_tokens" } }), {
            status: 400,
            headers: { "content-type": "application/json" },
          })
        : completion("ok");
    expect(await ask("sys", "user", { maxTokens: 500 })).toBe("ok");
    expect(calls).toHaveLength(2);
    expect(calls[1].max_completion_tokens).toBe(500);
    expect("temperature" in calls[1]).toBe(false);
  });

  it("hides provider details and the key when the gateway fails", async () => {
    handler = () => new Response("upstream exploded sk-test-not-real", { status: 500 });
    const err = await ask("sys", "user").catch((e: Error) => e);
    expect((err as Error).message).toBe("The AI gateway call failed. Check the server logs.");
    expect((err as Error).message).not.toContain("sk-test");
  });
});
