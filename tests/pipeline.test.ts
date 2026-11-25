import { describe, expect, it } from "vitest";
import { runPipeline } from "@/lib/pipeline";
import { AGENTS } from "@/lib/types";
import { INJECTION, collect, defaultScript, lastStatuses, makeDeps } from "./helpers";

const INPUT = { repoUrl: "https://github.com/acme/shop", brief: "Move the shop to the cloud and add a mobile app." };

describe("pipeline with a scripted fake model", () => {
  it("runs all nine agents end to end and produces every result", async () => {
    const { deps } = makeDeps(defaultScript());
    const c = collect();
    await runPipeline(INPUT, c.emit, { deps });

    const r = c.results();
    for (const key of ["repo", "health", "architecture", "findings", "stories", "requirements", "estimate", "critic", "proposal"] as const) {
      expect(r[key], `missing result: ${key}`).toBeDefined();
    }
    const statuses = lastStatuses(c.trace());
    for (const a of AGENTS) {
      expect(statuses.get(a.id), `no status for ${a.id}`).toBeDefined();
      expect(["failed", "running", "pending"]).not.toContain(statuses.get(a.id));
    }
    expect(r.proposal).toContain("client-ready proposal");
  });

  it("trace events are ordered, labelled live, and tool events carry input and output", async () => {
    const { deps } = makeDeps(defaultScript());
    const c = collect();
    await runPipeline(INPUT, c.emit, { deps });
    const trace = c.trace();
    expect(trace.length).toBeGreaterThan(20);
    trace.forEach((e, i) => {
      expect(e.source).toBe("live");
      if (i > 0) expect(e.seq).toBeGreaterThan(trace[i - 1].seq);
      if (e.kind === "handoff") expect(e.to).toBeDefined();
      if (e.kind === "tool") {
        expect(e.tool?.name).toBeTruthy();
        expect(e.tool?.input).toBeTruthy();
        expect(e.tool?.output).toBeTruthy();
      }
    });
  });

  it("the Critic verifies quotes, re-investigates via the Scout and sends bad findings back to the Architect", async () => {
    const { deps, calls } = makeDeps(defaultScript());
    const c = collect();
    await runPipeline(INPUT, c.emit, { deps });
    const trace = c.trace();
    const r = c.results();

    // Real handoffs happened
    expect(trace.some((e) => e.kind === "handoff" && e.agent === "critic" && e.to === "scout")).toBe(true);
    expect(trace.some((e) => e.kind === "handoff" && e.agent === "critic" && e.to === "architect")).toBe(true);
    expect(calls.fetch).toEqual(["src/db.js"]);
    expect(calls.fix).toBe(1);

    // Findings: verified ones kept (with line numbers), invented ones gone
    const titles = r.findings!.map((f) => f.title);
    expect(titles).toContain("SQL built from user input");
    expect(titles).toContain("Database connection string in code");
    expect(titles).toContain("Server port is hard-coded"); // corrected after the Critic's feedback
    expect(titles).not.toContain("Invented finding on a missing file");
    expect(titles).not.toContain("Invented quote");

    const sql = r.findings!.find((f) => f.title === "SQL built from user input")!;
    expect(sql.status).toBe("inferred");
    expect(sql.line).toBe(4);
    expect(sql.evidenceUrl).toContain("#L4");
    expect(sql.snippet).toContain("SELECT * FROM users");

    // The fetched file verified a finding the sampled content could not
    const db = r.findings!.find((f) => f.title === "Database connection string in code")!;
    expect(db.file).toBe("src/db.js");
    expect(db.line).toBe(3);

    expect(r.critic!.rounds).toBe(1);
    expect(r.critic!.droppedFindings).toBe(1);
  });

  it("stays bounded when the model keeps citing evidence that does not exist", async () => {
    const s = defaultScript();
    const bad = { findings: [{ title: "Still invented", severity: "high", detail: "x", file: "ghost.js", quote: "no such text in any file", recommendation: "" }] };
    s.architect = { ...(s.architect as object), findings: [bad.findings[0]] };
    s.fix = [bad];
    const { deps, calls } = makeDeps(s);
    const c = collect();
    await runPipeline(INPUT, c.emit, { deps });
    expect(calls.fix).toBe(2); // never an infinite loop
    const r = c.results();
    expect(r.findings!.map((f) => f.title)).not.toContain("Still invented");
    expect(r.critic!.droppedFindings).toBeGreaterThanOrEqual(1);
    expect(r.proposal).toBeDefined(); // the run still completes
  });

  it("estimate is deterministic, internally consistent and includes the Critic's contingency", async () => {
    const { deps } = makeDeps(defaultScript());
    const c = collect();
    await runPipeline(INPUT, c.emit, { deps });
    const est = c.results().estimate!;
    const sum = (k: "optimistic" | "likely" | "pessimistic") => est.lines.reduce((t, l) => t + l[k], 0);
    expect(est.totals.optimistic).toBe(sum("optimistic"));
    expect(est.totals.likely).toBe(sum("likely"));
    expect(est.totals.pessimistic).toBe(sum("pessimistic"));
    expect(est.cost.likely).toBe(est.totals.likely * est.rate);
    expect(est.contingencyPct).toBe(10);
    expect(est.totals.optimistic).toBeLessThanOrEqual(est.totals.likely);
    expect(est.totals.likely).toBeLessThanOrEqual(est.totals.pessimistic);
    // Findings ids the model cited must be real
    const stories = c.results().stories!;
    expect(stories[0].addresses).toEqual(["F1"]);
    expect(JSON.stringify(stories)).not.toContain("F99");
  });

  it("degrades gracefully when model calls fail, and never aborts with nothing", async () => {
    const s = defaultScript();
    s.planner = new Error("gateway down");
    s.architect = null;
    s.analyst = null;
    s.critic = new Error("gateway down");
    s.writer = new Error("gateway down");
    const { deps } = makeDeps(s);
    const c = collect();
    await runPipeline(INPUT, c.emit, { deps });
    const r = c.results();
    const st = lastStatuses(c.trace());
    expect(st.get("planner")).toBe("needs_review");
    expect(st.get("architect")).toBe("needs_review");
    expect(st.get("analyst")).toBe("needs_review");
    expect(st.get("writer")).toBe("needs_review");
    expect([...st.values()]).not.toContain("failed");
    expect(r.stories!.every((x) => x.source === "fallback")).toBe(true);
    expect(r.proposal).toContain("## Executive summary");
    expect(r.estimate!.totals.likely).toBeGreaterThan(0);
    // tool-verified findings survive even with no model at all
    expect(r.findings!.some((f) => f.tool === "OSV.dev")).toBe(true);
  });

  it("treats repository content as untrusted data", async () => {
    const { deps, prompts } = makeDeps(defaultScript());
    await runPipeline(INPUT, collect().emit, { deps });
    const withInjection = prompts.filter((p) => p.user.includes(INJECTION));
    expect(withInjection.length).toBeGreaterThan(0);
    for (const p of withInjection) {
      const at = p.user.indexOf(INJECTION);
      const open = p.user.lastIndexOf("<untrusted_", at);
      const close = p.user.indexOf("</untrusted_", at);
      expect(open).toBeGreaterThanOrEqual(0);
      expect(close).toBeGreaterThan(at);
      expect(p.system).toContain("SECURITY RULES");
    }
  });

  it("fails loudly (and marks the Scout failed) when the repository cannot be read", async () => {
    const s = defaultScript();
    s.scoutError = new Error("Repository not found.");
    const { deps } = makeDeps(s);
    const c = collect();
    await expect(runPipeline(INPUT, c.emit, { deps })).rejects.toThrow("Repository not found.");
    expect(lastStatuses(c.trace()).get("scout")).toBe("failed");
  });

  it("stops when cancelled", async () => {
    const { deps } = makeDeps(defaultScript());
    const ac = new AbortController();
    ac.abort();
    await expect(runPipeline(INPUT, collect().emit, { deps, signal: ac.signal })).rejects.toThrow(/cancelled/i);
  });

  it("rejects input that is not a GitHub repository", async () => {
    const { deps } = makeDeps(defaultScript());
    await expect(runPipeline({ repoUrl: "not a url", brief: "" }, collect().emit, { deps })).rejects.toThrow(/GitHub repo URL/);
  });
});
