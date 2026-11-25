"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, EmptyState, PageHeader, SourceBadge, StatusChip } from "@/components/ui";
import { agentsCompleted } from "@/lib/assessment";
import { dateStr } from "@/lib/format";
import { useAssessment } from "@/lib/store";

export default function HistoryPage() {
  const { history, open, remove, clear } = useAssessment();
  const router = useRouter();

  if (history.length === 0) {
    return (
      <>
        <PageHeader title="Assessment history" />
        <EmptyState title="Nothing saved yet" text="Completed assessments are saved in this browser (up to 10).">
          <Link className="btn primary" href="/assess">
            New assessment
          </Link>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Assessment history"
        subtitle="Saved in this browser only. Open one to review its report, trace and proposal."
        actions={
          <button
            className="btn"
            onClick={() => {
              if (window.confirm("Delete all saved assessments from this browser?")) clear();
            }}
          >
            Clear all
          </button>
        }
      />
      <Card>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Repository</th>
                <th>Date</th>
                <th>Health</th>
                <th>Findings</th>
                <th>Agents</th>
                <th>Source</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>
                    <b>{h.results.repo ? `${h.results.repo.owner}/${h.results.repo.repo}` : h.repoUrl}</b>
                  </td>
                  <td>{dateStr(h.startedAt)}</td>
                  <td>{h.results.health ? `${h.results.health.score}/100` : "n/a"}</td>
                  <td>{h.results.findings?.length ?? 0}</td>
                  <td>{agentsCompleted(h.events)}/9</td>
                  <td>
                    <SourceBadge source={h.source} />
                  </td>
                  <td>
                    <StatusChip status={h.status === "failed" ? "failed" : "completed"} />
                  </td>
                  <td className="row">
                    <button
                      className="btn"
                      onClick={() => {
                        open(h.id);
                        router.push("/insights");
                      }}
                    >
                      Open
                    </button>
                    <button className="btn" onClick={() => remove(h.id)} aria-label={`Delete assessment of ${h.repoUrl}`}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
