"use client";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { RequireAssessment } from "@/components/Require";
import { Card, PageHeader, SourceBadge } from "@/components/ui";

function Editor({ initial, name }: { initial: string; name: string }) {
  const [text, setText] = useState(initial);
  const [editing, setEditing] = useState(false);

  function download() {
    const blob = new Blob([text], { type: "text/markdown" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${name}-proposal.md`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <Card
      actions={
        <div className="row">
          <button className="btn" onClick={() => setEditing((v) => !v)}>
            {editing ? "Preview" : "Edit"}
          </button>
          <button className="btn" onClick={download}>
            Download .md
          </button>
          <button className="btn" onClick={() => window.print()}>
            Print / save as PDF
          </button>
        </div>
      }
    >
      {editing ? (
        <textarea className="md-edit" value={text} onChange={(e) => setText(e.target.value)} aria-label="Proposal text" />
      ) : (
        <article className="md print-area">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
        </article>
      )}
      <p className="hint">Edits are kept in this tab only. Download the Markdown to keep them.</p>
    </Card>
  );
}

export default function Proposal() {
  return (
    <RequireAssessment>
      {(a) => (
        <>
          <PageHeader title="Proposals & reports" subtitle="Client-ready proposal built from the evidence, the stories and the deterministic estimate." actions={<SourceBadge source={a.source} />} />
          {a.results.proposal ? (
            <Editor key={a.id} initial={a.results.proposal} name={a.results.repo?.repo ?? "proposal"} />
          ) : (
            <p className="hint">The Proposal Writer runs last…</p>
          )}
        </>
      )}
    </RequireAssessment>
  );
}
