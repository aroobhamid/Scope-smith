"use client";
import { RequireAssessment } from "@/components/Require";
import { MermaidView } from "@/components/visuals";
import { Card, FindingStatusBadge, PageHeader, SeverityBadge, SourceBadge } from "@/components/ui";

export default function Architecture() {
  return (
    <RequireAssessment>
      {(a) => {
        const { architecture: arch, repo, findings = [] } = a.results;
        const risks = findings.filter((f) => f.category === "Code");
        const link = (p: string) => (repo ? `${repo.url}/blob/${repo.branch}/${p}` : undefined);
        return (
          <>
            <PageHeader title="Architecture explorer" subtitle="Components inferred from sampled files. Every file path shown is checked to exist in the repository." actions={<SourceBadge source={a.source} />} />
            {!arch ? (
              <p className="hint">Waiting for the Architect…</p>
            ) : (
              <>
                <Card title="Summary">
                  <p>{arch.summary}</p>
                </Card>
                {arch.mermaid && (
                  <Card title="System diagram">
                    <MermaidView key={arch.mermaid} code={arch.mermaid} />
                  </Card>
                )}
                <Card title="Components and their files">
                  {arch.components.length === 0 ? (
                    <p className="hint">No components could be inferred.</p>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Component</th>
                            <th>Responsibility</th>
                            <th>Files</th>
                          </tr>
                        </thead>
                        <tbody>
                          {arch.components.map((c) => (
                            <tr key={c.name}>
                              <td><b>{c.name}</b></td>
                              <td>{c.description}</td>
                              <td className="files">
                                {c.files.map((f) => (
                                  <div key={f}>
                                    <a href={link(f)} target="_blank" rel="noreferrer">{f}</a>
                                  </div>
                                ))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
                <Card title="Architectural risks" subtitle="Code-level concerns, each anchored to a verified quote from the source">
                  {risks.length === 0 ? (
                    <p className="hint">No code-level risks survived the Critic&apos;s evidence check.</p>
                  ) : (
                    <ul className="plain">
                      {risks.map((f) => (
                        <li key={f.id}>
                          <SeverityBadge s={f.severity} /> <b>{f.title}</b> <FindingStatusBadge s={f.status} />
                          <div className="hint">
                            {f.detail}{" "}
                            {f.evidenceUrl && (
                              <a href={f.evidenceUrl} target="_blank" rel="noreferrer">{f.evidenceLabel}</a>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </>
            )}
          </>
        );
      }}
    </RequireAssessment>
  );
}
