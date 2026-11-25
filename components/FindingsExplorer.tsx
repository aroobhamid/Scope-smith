"use client";
import { useMemo, useState } from "react";
import { agentName } from "@/lib/assessment";
import { AGENTS, type AgentId, type Finding, type FindingStatus, type Severity } from "@/lib/types";
import { FindingStatusBadge, SeverityBadge } from "./ui";

const SEV_ORDER: Severity[] = ["critical", "high", "medium", "low"];

export function FindingsExplorer({ findings, categories }: { findings: Finding[]; categories?: string[] }) {
  const base = useMemo(
    () => (categories ? findings.filter((f) => categories.includes(f.category)) : findings),
    [findings, categories],
  );
  const [sev, setSev] = useState<Severity | "all">("all");
  const [cat, setCat] = useState("all");
  const [agent, setAgent] = useState<AgentId | "all">("all");
  const [status, setStatus] = useState<FindingStatus | "all">("all");
  const [q, setQ] = useState("");

  const cats = [...new Set(base.map((f) => f.category))].sort();
  const shown = base.filter(
    (f) =>
      (sev === "all" || f.severity === sev) &&
      (cat === "all" || f.category === cat) &&
      (agent === "all" || f.source === agent) &&
      (status === "all" || f.status === status) &&
      (!q || `${f.title} ${f.detail}`.toLowerCase().includes(q.toLowerCase())),
  );

  if (base.length === 0) return <p className="hint">No findings in this area.</p>;

  return (
    <div>
      <div className="row filters">
        <input type="search" placeholder="Search findings" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search findings" />
        <select value={sev} onChange={(e) => setSev(e.target.value as Severity | "all")} aria-label="Severity">
          <option value="all">All severities</option>
          {SEV_ORDER.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {cats.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={agent} onChange={(e) => setAgent(e.target.value as AgentId | "all")} aria-label="Agent">
          <option value="all">All agents</option>
          {AGENTS.filter((a) => base.some((f) => f.source === a.id)).map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as FindingStatus | "all")} aria-label="Status">
          <option value="all">All statuses</option>
          <option value="verified">Verified</option>
          <option value="inferred">Inferred</option>
          <option value="recommendation">Recommendation</option>
        </select>
        <span className="hint">{shown.length} of {base.length}</span>
      </div>

      {shown.length === 0 && <p className="hint">No findings match these filters.</p>}
      <div className="findings">
        {shown.map((f) => (
          <details key={f.id} className={`finding sev-${f.severity}`}>
            <summary>
              <SeverityBadge s={f.severity} />
              <b className="grow">{f.title}</b>
              <FindingStatusBadge s={f.status} />
              <span className="chip">{f.confidence} confidence</span>
            </summary>
            <div className="finding-body">
              <p className="hint">
                {f.category} · found by {agentName(f.source)} · tool: {f.tool}
              </p>
              <p>{f.detail}</p>
              {f.snippet && (
                <>
                  <p className="hint">Source evidence{f.file ? ` (${f.file}${f.line ? `, line ${f.line}` : ""})` : ""}</p>
                  <pre className="code">{f.snippet}</pre>
                </>
              )}
              {f.evidenceUrl && (
                <p>
                  Evidence:{" "}
                  <a href={f.evidenceUrl} target="_blank" rel="noreferrer">
                    {f.evidenceLabel ?? f.evidenceUrl}
                  </a>
                </p>
              )}
              {f.recommendation && (
                <p>
                  <b>Recommended action:</b> {f.recommendation}
                </p>
              )}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
