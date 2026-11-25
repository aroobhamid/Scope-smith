"use client";
import {
  Blocks,
  Calculator,
  ClipboardList,
  Compass,
  Gauge,
  ListChecks,
  PenLine,
  Scale,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { agentName, handoffEdges, type AgentView } from "@/lib/assessment";
import { plural, rel } from "@/lib/format";
import { AGENTS, type AgentId, type TraceEvent } from "@/lib/types";
import { StatusChip } from "./ui";

export const AGENT_ICON: Record<AgentId, LucideIcon> = {
  planner: ListChecks,
  scout: Compass,
  auditor: ShieldCheck,
  quality: Gauge,
  architect: Blocks,
  analyst: ClipboardList,
  estimator: Calculator,
  critic: Scale,
  writer: PenLine,
};

export function AgentCard({ id, view, findings }: { id: AgentId; view: AgentView; findings: number }) {
  const meta = AGENTS.find((a) => a.id === id)!;
  const Icon = AGENT_ICON[id];
  return (
    <div className={`agent-card st-${view.status}`}>
      <div className="agent-top">
        <span className="agent-icon">
          <Icon size={18} aria-hidden />
        </span>
        <div className="grow">
          <b>{meta.name}</b>
          <small>{meta.role}</small>
        </div>
        <StatusChip status={view.status} />
      </div>
      <p className="agent-task">{view.task || view.message || "Waiting for its turn"}</p>
      <div className="agent-meta">
        <span>{plural(view.tools, "tool call")}</span>
        <span>{plural(findings, "finding")}</span>
        <span>{plural(view.handoffs, "handoff")}</span>
      </div>
    </div>
  );
}

/** Only handoffs that actually happened are drawn. Nothing here is decorative. */
export function HandoffGraph({ events, agents }: { events: TraceEvent[]; agents: Record<AgentId, AgentView> }) {
  const W = 460;
  const H = 360;
  const cx = W / 2;
  const cy = H / 2;
  const R = 135;
  const NR = 24;
  const pos = Object.fromEntries(
    AGENTS.map((a, i) => {
      const ang = (Math.PI * 2 * i) / AGENTS.length - Math.PI / 2;
      return [a.id, { x: cx + Math.cos(ang) * R, y: cy + Math.sin(ang) * R }];
    }),
  ) as Record<AgentId, { x: number; y: number }>;
  const edges = handoffEdges(events);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Agent handoff graph">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--primary)" />
        </marker>
      </defs>
      {edges.map((e) => {
        const a = pos[e.from];
        const b = pos[e.to];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const x1 = a.x + (dx / len) * NR;
        const y1 = a.y + (dy / len) * NR;
        const x2 = b.x - (dx / len) * (NR + 4);
        const y2 = b.y - (dy / len) * (NR + 4);
        return (
          <g key={`${e.from}>${e.to}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--primary)" strokeWidth={1.5} markerEnd="url(#arrow)" opacity={0.7} />
            {e.count > 1 && (
              <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 3} fontSize={10} fill="var(--primary)" textAnchor="middle">
                ×{e.count}
              </text>
            )}
          </g>
        );
      })}
      {AGENTS.map((a, i) => (
        <g key={a.id}>
          <circle cx={pos[a.id].x} cy={pos[a.id].y} r={NR} className={`hg-node st-${agents[a.id].status}`} />
          <text x={pos[a.id].x} y={pos[a.id].y + 4} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--text)">
            {i + 1}
          </text>
          <text x={pos[a.id].x} y={pos[a.id].y + NR + 13} textAnchor="middle" fontSize={10} fill="var(--muted)">
            {a.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function Timeline({ events }: { events: TraceEvent[] }) {
  const [agent, setAgent] = useState<AgentId | "all">("all");
  const [keyOnly, setKeyOnly] = useState(false);
  const t0 = events[0]?.ts ?? 0;
  const shown = events.filter(
    (e) =>
      (agent === "all" || e.agent === agent || e.to === agent) &&
      (!keyOnly || ["tool", "handoff", "review", "finding"].includes(e.kind)),
  );

  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="inline">
          Agent
          <select value={agent} onChange={(e) => setAgent(e.target.value as AgentId | "all")}>
            <option value="all">All agents</option>
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline check">
          <input type="checkbox" checked={keyOnly} onChange={(e) => setKeyOnly(e.target.checked)} />
          Only tools, handoffs, reviews and findings
        </label>
        <span className="hint">{shown.length} of {events.length} events</span>
      </div>
      {shown.length === 0 ? (
        <p className="hint">No events yet.</p>
      ) : (
        <ol className="timeline">
          {shown.map((e) => (
            <li key={e.seq}>
              <details>
                <summary>
                  <span className="tl-time">{rel(e.ts - t0)}</span>
                  <span className="tl-agent">{agentName(e.agent)}</span>
                  <span className={`chip kind-${e.kind}`}>{e.kind}</span>
                  {e.kind === "handoff" && e.to && <span className="tl-to">→ {agentName(e.to)}</span>}
                  {e.kind === "status" && e.status && <StatusChip status={e.status} />}
                  {e.source === "demo" && <span className="chip src-demo">demo</span>}
                  <span className="tl-msg">{e.kind === "tool" ? `${e.tool?.name} → ${e.tool?.output}` : e.message}</span>
                </summary>
                <div className="tl-body">
                  {e.tool && (
                    <dl>
                      <dt>Tool</dt>
                      <dd>{e.tool.name}</dd>
                      <dt>Input</dt>
                      <dd>{e.tool.input}</dd>
                      <dt>Result</dt>
                      <dd>{e.tool.output}</dd>
                      {e.tool.ms !== undefined && (
                        <>
                          <dt>Duration</dt>
                          <dd>{e.tool.ms} ms</dd>
                        </>
                      )}
                    </dl>
                  )}
                  {!e.tool && <p>{e.message}</p>}
                  {e.evidence?.url && (
                    <p>
                      Evidence:{" "}
                      <a href={e.evidence.url} target="_blank" rel="noreferrer">
                        {e.evidence.label}
                      </a>
                    </p>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
