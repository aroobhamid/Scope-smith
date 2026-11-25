"use client";
import { RequireAssessment } from "@/components/Require";
import { Radar, SeverityBars } from "@/components/charts";
import { Card, Kpi, PageHeader, SourceBadge, StatusChip } from "@/components/ui";
import { QUALITY_CATEGORIES, SECURITY_CATEGORIES, severityCounts } from "@/lib/assessment";
import { dateStr, fmt } from "@/lib/format";

export default function Insights() {
  return (
    <RequireAssessment>
      {(a) => {
        const { repo, health, findings = [] } = a.results;
        const sec = findings.filter((f) => SECURITY_CATEGORIES.includes(f.category));
        const qual = findings.filter((f) => QUALITY_CATEGORIES.includes(f.category));
        const byCat = qual.reduce<Record<string, number>>((m, f) => ({ ...m, [f.category]: (m[f.category] ?? 0) + 1 }), {});
        return (
          <>
            <PageHeader title="Repository insights" subtitle="Summary, technical health, security and quality for the selected assessment." actions={<SourceBadge source={a.source} />} />
            {!repo || !health ? (
              <p className="hint">Waiting for the Scout and Quality Analyst to finish…</p>
            ) : (
              <>
                <div className="kpis">
                  <Kpi label="Repository" value={<a href={repo.url} target="_blank" rel="noreferrer">{repo.repo}</a>} hint={`Owner: ${repo.owner}`} tone="accent" />
                  <Kpi label="Primary language" value={repo.languages[0] ?? "n/a"} hint={repo.languages.slice(1, 3).join(", ")} />
                  <Kpi label="Files analysed" value={`${fmt(repo.filesSampled)} of ${fmt(repo.filesTotal)}`} hint="Key files are sampled, not all read" />
                  <Kpi label="Dependencies analysed" value={fmt(repo.depsAnalysed)} hint="Declared versions in manifests" />
                  <Kpi label="Assessment date" value={dateStr(a.startedAt)} />
                  <Kpi label="Status" value={<StatusChip status={a.status === "failed" ? "failed" : a.status === "running" ? "running" : "completed"} />} />
                </div>

                <div className="grid2">
                  <Card title="Technical health" subtitle="Deterministic checks, not model opinion">
                    <div className="health-row">
                      <div className="score">
                        {health.score}
                        <span>/100</span>
                      </div>
                      <Radar health={health} />
                    </div>
                  </Card>
                  <Card title="Dimension scores">
                    {health.dimensions.map((d) => (
                      <div className="dim" key={d.name}>
                        <div className="row spread">
                          <b>{d.name}</b>
                          <span>{d.score}</span>
                        </div>
                        <div className="bar-track">
                          <i style={{ width: `${d.score}%` }} />
                        </div>
                        <span className="hint">{d.note}</span>
                      </div>
                    ))}
                  </Card>
                </div>

                <div className="grid2">
                  <Card title="Security overview" subtitle={`${sec.length} findings across dependencies and secrets`}>
                    <SeverityBars counts={severityCounts(sec)} />
                    <p className="hint">Affected packages: {findings.filter((f) => f.tool === "OSV.dev").length}</p>
                  </Card>
                  <Card title="Quality overview" subtitle={`${qual.length} findings across tests, CI, maintenance and code`}>
                    {Object.keys(byCat).length === 0 ? (
                      <p className="hint">No quality findings.</p>
                    ) : (
                      <ul className="edge-list">
                        {Object.entries(byCat).map(([c, n]) => (
                          <li key={c}>
                            <b>{c}</b>
                            <span className="chip">{n}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>

                <p className="hint">
                  Coverage: {repo.filesSampled} of {fmt(repo.filesTotal)} files were read in full for code analysis and secret scanning; the file tree, commit history and dependency manifests were analysed completely.
                </p>
              </>
            )}
          </>
        );
      }}
    </RequireAssessment>
  );
}
