"use client";
import { RequireAssessment } from "@/components/Require";
import { FindingsExplorer } from "@/components/FindingsExplorer";
import { Card, Kpi, PageHeader, SourceBadge } from "@/components/ui";
import { QUALITY_CATEGORIES } from "@/lib/assessment";

export default function Quality() {
  return (
    <RequireAssessment>
      {(a) => {
        const dims = a.results.health?.dimensions ?? [];
        const pick = (n: string) => dims.find((d) => d.name === n);
        return (
          <>
            <PageHeader title="Code quality" subtitle="Tests, CI, maintainability, activity and code-level concerns." actions={<SourceBadge source={a.source} />} />
            <div className="kpis">
              {["Testing", "Maintainability", "Activity", "Dependencies"].map((n) => {
                const d = pick(n);
                return <Kpi key={n} label={n} value={d ? `${d.score}/100` : "n/a"} hint={d?.note} tone={d && d.score < 50 ? "bad" : d && d.score < 75 ? "warn" : "good"} />;
              })}
            </div>
            <Card title="Findings" subtitle="Code-level findings are model-inferred and anchored to a verified source quote; the rest are tool-verified.">
              <FindingsExplorer findings={a.results.findings ?? []} categories={QUALITY_CATEGORIES} />
            </Card>
          </>
        );
      }}
    </RequireAssessment>
  );
}
