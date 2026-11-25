import {
  AGENTS,
  type AgentId,
  type AgentStatus,
  type Finding,
  type Results,
  type Severity,
  type StreamEvent,
  type TraceEvent,
} from "./types";

export type Assessment = {
  id: string;
  source: "live" | "demo";
  repoUrl: string;
  brief: string;
  startedAt: number;
  status: "running" | "completed" | "failed";
  error?: string;
  events: TraceEvent[];
  results: Results;
};

export const DEMO_REPO_URL = "https://github.com/OWASP/NodeGoat";
export const SECURITY_CATEGORIES = ["Security", "Dependencies"];
export const QUALITY_CATEGORIES = ["Testing", "DevOps", "Maintainability", "Maintenance", "Team", "Code"];
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

export const agentName = (id: AgentId) => AGENTS.find((a) => a.id === id)?.name ?? id;

/** Folds one streamed event into an assessment. Used by both the live store and the saved copy. */
export function applyEvent(a: Assessment, e: StreamEvent): Assessment {
  if (e.type === "trace") return { ...a, events: [...a.events, e.event] };
  if (e.type === "result") return { ...a, results: { ...a.results, [e.key]: e.data } };
  if (e.type === "error") return { ...a, error: e.message };
  return a;
}

export type AgentView = {
  status: AgentStatus;
  message: string;
  task: string;
  tools: number;
  handoffs: number;
};

/** Agent cards are derived purely from the real event stream. */
export function deriveAgents(events: TraceEvent[]): Record<AgentId, AgentView> {
  const out = Object.fromEntries(
    AGENTS.map((a) => [a.id, { status: "pending", message: "", task: "", tools: 0, handoffs: 0 }]),
  ) as Record<AgentId, AgentView>;
  for (const e of events) {
    const v = out[e.agent];
    if (e.kind === "status" && e.status) {
      v.status = e.status;
      v.message = e.message;
    } else if (e.kind === "tool") {
      v.tools++;
      v.task = `${e.tool?.name}: ${e.tool?.output ?? ""}`;
    } else if (e.kind === "handoff") {
      v.handoffs++;
      v.task = `Handed off to ${e.to ? agentName(e.to) : "next agent"}`;
    } else if (e.kind === "task" || e.kind === "review" || e.kind === "finding") {
      v.task = e.message;
    }
  }
  return out;
}

export function agentsCompleted(events: TraceEvent[]): number {
  return Object.values(deriveAgents(events)).filter((v) => v.status === "completed").length;
}

export function handoffEdges(events: TraceEvent[]): { from: AgentId; to: AgentId; count: number }[] {
  const m = new Map<string, { from: AgentId; to: AgentId; count: number }>();
  for (const e of events) {
    if (e.kind !== "handoff" || !e.to) continue;
    const k = `${e.agent}>${e.to}`;
    const cur = m.get(k);
    if (cur) cur.count++;
    else m.set(k, { from: e.agent, to: e.to, count: 1 });
  }
  return [...m.values()];
}

export function severityCounts(findings: Finding[]): Record<Severity, number> {
  const c: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) c[f.severity]++;
  return c;
}

export function portfolio(history: Assessment[]) {
  const withData = history.filter((h) => h.results.health);
  const findings = withData.flatMap((h) => h.results.findings ?? []);
  const scores = withData.map((h) => h.results.health!.score);
  return {
    assessments: history.length,
    repos: new Set(history.map((h) => h.repoUrl.toLowerCase())).size,
    demo: history.filter((h) => h.source === "demo").length,
    avgHealth: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    severity: severityCounts(findings),
    qualityHigh: findings.filter(
      (f) => QUALITY_CATEGORIES.includes(f.category) && (f.severity === "critical" || f.severity === "high"),
    ).length,
    risks: findings.length,
  };
}
