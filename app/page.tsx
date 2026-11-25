"use client";
import { Activity, AlertTriangle, Gauge, GitBranch, ShieldAlert, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Radar, SeverityBars, TrendLine } from "@/components/charts";
import { Card, EmptyState, Kpi, PageHeader, SeverityBadge, SourceBadge, StatusChip } from "@/components/ui";
import { agentsCompleted, DEMO_REPO_URL, portfolio, severityCounts, type Assessment } from "@/lib/assessment";
import { dateStr } from "@/lib/format";
import { useAssessment } from "@/lib/store";
import type { AgentStatus } from "@/lib/types";

const statusOf = (a: Assessment): AgentStatus => (a.status === "running" ? "running" : a.status === "failed" ? "failed" : "completed");

export default function Dashboard() {
  const { history, run, open, start } = useAssessment();
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "live" | "demo">("all");
  const [sort, setSort] = useState<"date" | "health">("date");

  const latest = run ?? history[0] ?? null;
  const p = portfolio(history);
  const rows = history
    .filter((h) => filter === "all" || h.source === filter)
    .sort((a, b) => (sort === "date" ? b.startedAt - a.startedAt : (b.results.health?.score ?? -1) - (a.results.health?.score ?? -1)));
  const trend = history
    .filter((h) => h.results.health)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((h) => ({ label: `${h.results.repo?.repo ?? "run"} · ${dateStr(h.startedAt)}`, value: h.results.health!.score }));
  const latestWithHealth = history.find((h) => h.results.health);

  if (!latest) {
    return (
      <>
        <PageHeader title="Dashboard" subtitle="Software intelligence and repository assessment" />
        <EmptyState
          title="Welcome to ScopeSmith"
          text="Paste a public GitHub repo and a client brief. A team of nine AI agents audits the code, estimates the work and writes the proposal. Nothing has been assessed in this browser yet."
        >
          <Link className="btn primary" href="/assess">
            Start an assessment
          </Link>
          <button
            className="btn"
            onClick={() => {
              void start({ repoUrl: DEMO_REPO_URL, brief: "", passcode: "", demo: true });
              router.push("/workspace");
            }}
          >
            Try the demo (no key needed)
          </button>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Overview of assessments saved in this browser. Nothing here is invented: every number comes from a saved run."
        actions={
          <Link className="btn primary" href="/assess">
            New assessment
          </Link>
        }
      />

      <div className="kpis">
        <Kpi label="Repositories assessed" value={p.repos} icon={<GitBranch size={18} />} tone="accent" />
        <Kpi label="Assessments saved" value={p.assessments} hint={p.demo ? `${p.demo} demo` : "all live"} icon={<Activity size={18} />} />
        <Kpi label="Average health" value={p.avgHealth === null ? "n/a" : `${p.avgHealth}/100`} icon={<Gauge size={18} />} tone={p.avgHealth !== null && p.avgHealth < 50 ? "bad" : "good"} />
        <Kpi label="Critical findings" value={p.severity.critical} icon={<ShieldAlert size={18} />} tone={p.severity.critical ? "bad" : "good"} />
        <Kpi label="High-priority quality issues" value={p.qualityHigh} icon={<Wrench size={18} />} tone={p.qualityHigh ? "warn" : "good"} />
        <Kpi label="Identified technical risks" value={p.risks} icon={<AlertTriangle size={18} />} />
      </div>

      <div className="grid3">
        <Card title="Findings by severity" subtitle="Across all saved assessments">
          {p.risks ? <SeverityBars counts={p.severity} /> : <p className="hint">No findings yet.</p>}
        </Card>
        <Card title="Latest health profile" subtitle={latestWithHealth?.results.repo ? `${latestWithHealth.results.repo.owner}/${latestWithHealth.results.repo.repo}` : undefined}>
          {latestWithHealth?.results.health ? <Radar health={latestWithHealth.results.health} /> : <p className="hint">Waiting for a health score.</p>}
        </Card>
        <Card title="Health over assessments">
          {trend.length >= 2 ? (
            <TrendLine points={trend} />
          ) : (
            <p className="hint">A trend needs at least two assessments. Run another one to see how health changes.</p>
          )}
        </Card>
      </div>

      <Card
        title="Latest AI investigation"
        actions={
          <Link className="btn" href="/workspace">
            Open workspace
          </Link>
        }
      >
        <div className="row spread">
          <div>
            <b>{latest.results.repo ? `${latest.results.repo.owner}/${latest.results.repo.repo}` : latest.repoUrl}</b>
            <p className="hint">{dateStr(latest.startedAt)}</p>
          </div>
          <div className="row">
            <SourceBadge source={latest.source} />
            <StatusChip status={statusOf(latest)} />
          </div>
        </div>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={9} aria-valuenow={agentsCompleted(latest.events)}>
          <i style={{ width: `${(agentsCompleted(latest.events) / 9) * 100}%` }} />
        </div>
        <p className="hint">{agentsCompleted(latest.events)} of 9 agents completed</p>
      </Card>

      <Card
        title="Recent assessments"
        actions={
          <div className="row">
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter by source">
              <option value="all">All sources</option>
              <option value="live">Live AI</option>
              <option value="demo">Demo data</option>
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
              <option value="date">Newest first</option>
              <option value="health">Highest health</option>
            </select>
          </div>
        }
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Repository</th>
                <th>Health</th>
                <th>Security</th>
                <th>Quality</th>
                <th>Date</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => {
                const f = h.results.findings ?? [];
                const c = severityCounts(f.filter((x) => ["Security", "Dependencies"].includes(x.category)));
                const q = f.filter((x) => !["Security", "Dependencies"].includes(x.category) && (x.severity === "critical" || x.severity === "high")).length;
                return (
                  <tr key={h.id}>
                    <td>
                      <b>{h.results.repo ? `${h.results.repo.owner}/${h.results.repo.repo}` : "n/a"}</b>
                      <div className="hint">
                        <a href={h.repoUrl} target="_blank" rel="noreferrer">
                          {h.repoUrl.replace("https://", "")}
                        </a>{" "}
                        <SourceBadge source={h.source} />
                      </div>
                    </td>
                    <td>{h.results.health ? `${h.results.health.score}/100` : "n/a"}</td>
                    <td>{c.critical + c.high ? <SeverityBadge s={c.critical ? "critical" : "high"} /> : <span className="hint">no critical/high</span>} {c.critical + c.high > 0 && <span className="hint">{c.critical} crit · {c.high} high</span>}</td>
                    <td>{q ? `${q} high-priority` : <span className="hint">none high-priority</span>}</td>
                    <td>{dateStr(h.startedAt)}</td>
                    <td>
                      <StatusChip status={statusOf(h)} />
                    </td>
                    <td>
                      <button
                        className="btn"
                        onClick={() => {
                          open(h.id);
                          router.push("/insights");
                        }}
                      >
                        View report
                      </button>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="hint">
                    No saved assessments match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="hint">Saved in this browser only (up to 10). Other visitors see their own history.</p>
      </Card>
    </>
  );
}
