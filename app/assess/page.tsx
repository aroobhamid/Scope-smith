"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, PageHeader } from "@/components/ui";
import { DEMO_REPO_URL } from "@/lib/assessment";
import { useAssessment } from "@/lib/store";

const EXAMPLES = [
  { label: "OWASP NodeGoat (intentionally vulnerable Node app)", repo: "https://github.com/OWASP/NodeGoat" },
  { label: "Flask (Python)", repo: "https://github.com/pallets/flask" },
  { label: "Express (Node)", repo: "https://github.com/expressjs/express" },
];
const SAMPLE_BRIEF =
  "The client runs this application on a single on-prem server. They want to move to cloud hosting, add a mobile app for customers, and fix security and performance problems before their next audit.";

export default function NewAssessment() {
  const { start, running } = useAssessment();
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");
  const [brief, setBrief] = useState("");
  const [passcode, setPasscode] = useState("");
  const [choice, setChoice] = useState<"live" | "demo" | null>(null);
  const [status, setStatus] = useState<{ live: boolean; passcodeRequired: boolean } | null>(null);

  useEffect(() => {
    let off = false;
    fetch("/api/status")
      .then((r) => r.json())
      .then((j: { live: boolean; passcodeRequired: boolean }) => {
        if (!off) setStatus(j);
      })
      .catch(() => {
        if (!off) setStatus({ live: false, passcodeRequired: false });
      });
    return () => {
      off = true;
    };
  }, []);

  const liveAvailable = status?.live ?? false;
  const mode = choice ?? (liveAvailable ? "live" : "demo");
  const canStart = !running && (mode === "demo" || (liveAvailable && repoUrl.trim().length > 0));

  function go() {
    void start({ repoUrl: mode === "demo" ? DEMO_REPO_URL : repoUrl, brief, passcode, demo: mode === "demo" });
    router.push("/workspace");
  }

  return (
    <>
      <PageHeader title="New assessment" subtitle="Enter a public GitHub repository and an optional client brief, then watch the agents work." />
      <div className="grid2">
        <Card title="Repository and brief">
          <label htmlFor="repo">Public GitHub repository</label>
          <input
            id="repo"
            value={mode === "demo" ? DEMO_REPO_URL : repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            disabled={mode === "demo"}
            placeholder="https://github.com/owner/repo"
          />
          {mode === "live" && (
            <div className="row" style={{ marginTop: 8 }}>
              {EXAMPLES.map((x) => (
                <button
                  key={x.repo}
                  className="chip btn-chip"
                  type="button"
                  onClick={() => {
                    setRepoUrl(x.repo);
                    if (!brief) setBrief(SAMPLE_BRIEF);
                  }}
                >
                  {x.label}
                </button>
              ))}
            </div>
          )}
          <label htmlFor="brief">Client brief (optional)</label>
          <textarea
            id="brief"
            rows={5}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            disabled={mode === "demo"}
            placeholder="What does the client want? e.g. move to the cloud, add a mobile app, fix slow checkout"
          />
          {mode === "live" && status?.passcodeRequired && (
            <>
              <label htmlFor="pass">Passcode</label>
              <input id="pass" type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="off" />
            </>
          )}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={go} disabled={!canStart}>
              {mode === "demo" ? "Replay the demo" : "Start assessment"}
            </button>
            {running && <span className="hint">An assessment is already running.</span>}
          </div>
          <p className="hint">Public repositories and made-up briefs only. Do not paste client or company data.</p>
        </Card>

        <Card title="How to run it">
          <div className="mode-pick" role="radiogroup" aria-label="Mode">
            <button
              role="radio"
              aria-checked={mode === "live"}
              className={`mode ${mode === "live" ? "on" : ""}`}
              disabled={!liveAvailable}
              onClick={() => setChoice("live")}
            >
              <b>Live AI assessment</b>
              <span>
                Nine agents call real tools (GitHub, OSV.dev, npm) and the AI model. Takes about one to two minutes.
              </span>
              {status && !liveAvailable && <em>Not available: the AI gateway is not configured on this server.</em>}
              {!status && <em>Checking availability…</em>}
            </button>
            <button role="radio" aria-checked={mode === "demo"} className={`mode ${mode === "demo" ? "on" : ""}`} onClick={() => setChoice("demo")}>
              <b>Demo (no key needed)</b>
              <span>
                Replays a recorded run on OWASP NodeGoat. The repo facts, vulnerabilities and health score are real recorded data; the architecture, stories, Critic notes and proposal text are labelled samples.
              </span>
            </button>
          </div>
        </Card>
      </div>
    </>
  );
}
