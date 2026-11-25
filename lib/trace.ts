import type { AgentId, AgentStatus, Emit, ResultKey, TraceEvent } from "./types";

/**
 * Emits structured execution events. Every event is produced by real pipeline code,
 * with a sequence number and timestamp. `source` marks recorded demo data as such.
 */
export function createTracer(emit: Emit, source: "live" | "demo", now: () => number = Date.now) {
  let seq = 0;
  const push = (e: Omit<TraceEvent, "seq" | "ts" | "source">) =>
    emit({ type: "trace", event: { seq: ++seq, ts: now(), source, ...e } });

  return {
    status: (agent: AgentId, status: AgentStatus, message: string) =>
      push({ agent, kind: "status", status, message }),
    task: (agent: AgentId, message: string) => push({ agent, kind: "task", message }),
    tool: (agent: AgentId, name: string, input: string, output: string, ms?: number) =>
      push({ agent, kind: "tool", message: name, tool: { name, input, output, ms } }),
    finding: (agent: AgentId, message: string, evidence?: { label: string; url?: string }) =>
      push({ agent, kind: "finding", message, evidence }),
    handoff: (from: AgentId, to: AgentId, message: string) =>
      push({ agent: from, kind: "handoff", to, message }),
    review: (agent: AgentId, message: string, status?: AgentStatus) =>
      push({ agent, kind: "review", message, status }),
    note: (agent: AgentId, message: string) => push({ agent, kind: "note", message }),
    result: (key: ResultKey, data: unknown) => emit({ type: "result", key, data }),
  };
}

export type Tracer = ReturnType<typeof createTracer>;
