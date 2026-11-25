import { timingSafeEqual } from "node:crypto";
import { llmConfigured } from "@/lib/llm";
import { runPipeline } from "@/lib/pipeline";
import { runDemo } from "@/lib/demo";
import { allow } from "@/lib/ratelimit";
import type { StreamEvent } from "@/lib/types";

export const maxDuration = 300;

const safeEqual = (a: string, b: string) => {
  const A = Buffer.from(a);
  const B = Buffer.from(b);
  return A.length === B.length && timingSafeEqual(A, B);
};

export async function POST(req: Request) {
  let body: { repoUrl?: unknown; brief?: unknown; passcode?: unknown; demo?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }

  const repoUrl = typeof body.repoUrl === "string" ? body.repoUrl.slice(0, 200) : "";
  const brief = typeof body.brief === "string" ? body.brief.slice(0, 2000) : "";
  const passcode = typeof body.passcode === "string" ? body.passcode : "";
  // Demo replays a recorded run: no LLM, no network, no cost, so it needs no passcode or rate limit.
  const demo = body.demo === true;

  if (!demo) {
    const required = process.env.APP_PASSCODE;
    if (required && !safeEqual(passcode, required)) {
      return Response.json({ error: "Wrong or missing passcode." }, { status: 401 });
    }
    if (!llmConfigured()) {
      return Response.json(
        { error: "The server is not configured yet (missing LITELLM_* settings). You can still try the demo." },
        { status: 500 },
      );
    }
    if (!repoUrl) {
      return Response.json({ error: "Enter a GitHub repository URL." }, { status: 400 });
    }
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    const limit = Number(process.env.RATE_LIMIT_PER_HOUR) || 6;
    const rl = allow(ip, limit);
    if (!rl.ok) {
      return Response.json(
        { error: `Rate limit reached. Try again in about ${Math.ceil(rl.retryAfterSec / 60)} minute(s), or use the demo.` },
        { status: 429 },
      );
    }
  }

  // Stop spending model budget if the visitor closes the tab.
  const abort = new AbortController();
  req.signal.addEventListener("abort", () => abort.abort());

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client disconnected */
        }
      };
      try {
        if (demo) await runDemo(emit);
        else await runPipeline({ repoUrl, brief }, emit, { signal: abort.signal });
        emit({ type: "done" });
      } catch (err) {
        console.error("pipeline failed", err);
        emit({ type: "error", message: err instanceof Error ? err.message : "Something went wrong." });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
