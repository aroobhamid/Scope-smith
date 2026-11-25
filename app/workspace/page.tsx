"use client";
import Link from "next/link";
import { RequireAssessment } from "@/components/Require";
import { Card, PageHeader, SourceBadge } from "@/components/ui";
import { AgentCard, HandoffGraph, Timeline } from "@/components/workspace";
import { agentName, deriveAgents, handoffEdges } from "@/lib/assessment";
import { useAssessment } from "@/lib/store";
import { AGENTS } from "@/lib/types";

export default function Workspace() {
  const { cancel, running } = useAssessment();
  return (
    <RequireAssessment>
      {(a) => {
        const agents = deriveAgents(a.events);
        const findings = a.results.findings ?? [];
        const edges = handoffEdges(a.events);
        const repo = a.results.repo;
        return (
          <>
            <PageHeader
              title="Agent workspace"
              subtitle={`${repo ? `${repo.owner}/${repo.repo}` : a.repoUrl} · every card and event below comes from the backend execution stream`}
              actions={
                <>
                  <SourceBadge source={a.source} />
                  {running && a.status === "running" && (
                    <button className="btn" onClick={cancel}>
                      Cancel
                    </button>
                  )}
                  {a.status !== "running" && a.results.health && (
                    <Link className="btn primary" href="/insights">
                      View insights
                    </Link>
                  )}
                </>
              }
            />
            {a.source === "demo" && (
              <div className="notice" role="note">
                <b>Demo mode.</b> Repo facts, health score, vulnerabilities and evidence links were recorded from a real run on OWASP NodeGoat. The architecture, user stories, Critic notes and proposal text are hand-written samples, not live AI output. Every event below is tagged &quot;demo&quot;.
              </div>
            )}
            {a.error && (
              <div className="error" role="alert">
                {a.error}
              </div>
            )}

            <div className="agent-grid">
              {AGENTS.map((m) => (
                <AgentCard key={m.id} id={m.id} view={agents[m.id]} findings={findings.filter((f) => f.source === m.id).length} />
              ))}
            </div>

            <div className="grid2">
              <Card title="Collaboration graph" subtitle="Arrows appear only when an agent actually hands work to another.">
                <HandoffGraph events={a.events} agents={agents} />
              </Card>
              <Card title="Handoffs so far" subtitle={`${edges.reduce((n, e) => n + e.count, 0)} handoffs between agents`}>
                {edges.length === 0 ? (
                  <p className="hint">No handoffs yet.</p>
                ) : (
                  <ul className="edge-list">
                    {edges.map((e) => (
                      <li key={`${e.from}>${e.to}`}>
                        <b>{agentName(e.from)}</b> → <b>{agentName(e.to)}</b>
                        {e.count > 1 && <span className="chip">×{e.count}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <Card title="Execution timeline" subtitle="Expand an event to see tool input, tool result and evidence.">
              <Timeline events={a.events} />
            </Card>
          </>
        );
      }}
    </RequireAssessment>
  );
}
