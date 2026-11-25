"use client";
import { RequireAssessment } from "@/components/Require";
import { SeverityBars } from "@/components/charts";
import { FindingsExplorer } from "@/components/FindingsExplorer";
import { Card, Kpi, PageHeader, SourceBadge } from "@/components/ui";
import { SECURITY_CATEGORIES, severityCounts } from "@/lib/assessment";

export default function Security() {
  return (
    <RequireAssessment>
      {(a) => {
        const sec = (a.results.findings ?? []).filter((f) => SECURITY_CATEGORIES.includes(f.category));
        const c = severityCounts(sec);
        const score = a.results.health?.dimensions.find((d) => d.name === "Security");
        return (
          <>
            <PageHeader title="Security & vulnerabilities" subtitle="Known vulnerabilities from OSV.dev, outdated dependencies and secret scanning." actions={<SourceBadge source={a.source} />} />
            <div className="kpis">
              <Kpi label="Security score" value={score ? `${score.score}/100` : "n/a"} hint={score?.note} tone={score && score.score < 50 ? "bad" : "good"} />
              <Kpi label="Critical" value={c.critical} tone={c.critical ? "bad" : "good"} />
              <Kpi label="High" value={c.high} tone={c.high ? "warn" : "good"} />
              <Kpi label="Medium" value={c.medium} />
              <Kpi label="Low" value={c.low} />
            </div>
            <div className="grid2">
              <Card title="Severity distribution">
                <SeverityBars counts={c} />
              </Card>
              <Card title="How this was checked">
                <ul className="plain">
                  <li>Dependency versions are read from manifests (npm, PyPI) and checked against OSV.dev.</li>
                  <li>Versions are the declared minimums, not lockfile-resolved versions, so results can differ from a full build.</li>
                  <li>Secret scanning covers the sampled source files only. The value of any match is never shown.</li>
                </ul>
              </Card>
            </div>
            <Card title="Findings">
              <FindingsExplorer findings={a.results.findings ?? []} categories={SECURITY_CATEGORIES} />
            </Card>
          </>
        );
      }}
    </RequireAssessment>
  );
}
