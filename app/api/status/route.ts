import { connection } from "next/server";
import { llmConfigured } from "@/lib/llm";

/** Tells the UI whether live AI runs are available. Returns booleans only, never any configuration values. */
export async function GET() {
  await connection(); // evaluate on every request, never at build time
  return Response.json({
    live: llmConfigured(),
    passcodeRequired: Boolean(process.env.APP_PASSCODE),
  });
}
