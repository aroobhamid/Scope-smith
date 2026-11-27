import type { z } from "zod";
import { liveDeps, type Deps } from "./deps";
import { buildProposal, fallbackStories, type ProposalCtx } from "./fallback";
import { blobUrl, isSource, parseRepo, type RepoFacts } from "./github";
import { locateQuote } from "./evidence";
import { estimate } from "./estimate";
import { computeHealth, computeMetrics, deterministicFindings } from "./metrics";
import { parseDeps, scanSecrets, type OutdatedDep, type VulnPackage } from "./osv";
import { RULES, untrusted } from "./safety";
import { ArchitectOut, CriticOut, FixOut, PlannerOut, StoriesOut, type CandidateFinding } from "./schemas";
import { createTracer } from "./trace";
import type {
  Architecture,
  Emit,
  Finding,
  RepoSummary,
  Requirements,
  Severity,
  Story,
} from "./types";

type Input = { repoUrl: string; brief: string };
export type RunOptions = { deps?: Deps; signal?: AbortSignal; now?: () => number };

const SEV: Severity[] = ["critical", "high", "medium", "low"];
const sevRank = (s: Severity) => SEV.indexOf(s);
const MAX_FIX_ROUNDS = 2;
const MAX_FETCH = 6;
const TRUNCATED_AT = 2400;

const PLANNER_SYS =
  "You are the Planner on a software consultancy's presales team. Given a client brief and a repository name, decide what the team must establish. " +
  'Return {"goals": string[] (max 5 client goals), "focus": string[] (max 6 lowercase keywords likely to appear in relevant file paths, e.g. "checkout","auth"), "risks": string[] (max 4 things to watch for)}.';

const FINDING_SHAPE =
  '"findings": [{"title","severity": "critical"|"high"|"medium"|"low","detail","file","quote","recommendation"}] (max 6 code-level concerns). ' +
  'Every finding MUST include "file" (an exact path from the provided file list) and "quote" (a verbatim excerpt of 10-200 characters copied exactly from that file\'s provided content). ' +
  "Findings whose quote cannot be found in the file will be rejected by the Critic.";

const ARCH_SYS =
  "You are the Architect on a software consultancy's presales team. Infer the architecture from the evidence provided and nothing else. " +
  'Return {"summary": string (2-3 sentences), "components": [{"name","description","files": string[]}] (max 8), ' +
  '"mermaid": a Mermaid flowchart (start with "flowchart TD", max 12 nodes, node labels in double quotes, simple alphanumeric node ids), ' +
  FINDING_SHAPE;

const FIX_SYS =
  "You are the Architect, revising findings that the Critic rejected for lacking verifiable evidence. " +
  'Return {"findings": [...]} containing only corrected findings, each shaped as {"title","severity","detail","file","quote","recommendation"}. ' +
  'Use a "file" from the files whose content is provided and a verbatim "quote" copied exactly from it. Omit any finding you cannot support.';

const ANALYST_SYS =
  "You are the Requirements Analyst on a software consultancy's presales team. Compare the client brief with the repository assessment and produce 6-9 delivery user stories. " +
  "Include remediation stories for the most serious findings and cite finding ids in findingIds. " +
  'Return {"stories": [{"title","description","acceptance": string[] (2-3 testable criteria), "area": one of security|testing|devops|migration|feature|performance|docs|refactor, ' +
  '"size": "S"|"M"|"L"|"XL", "phase": "foundation"|"build"|"launch", "findingIds": string[]}], ' +
  '"assumptions": string[], "ambiguities": string[] (unclear points in the brief), "exclusions": string[] (what is out of scope)}.';

const CRITIC_SYS =
  "You are the sceptical Critic on a software consultancy's presales team. Review the stories and estimate against the evidence. " +
  "Look for missing work, unrealistic optimism, contradictions with the deterministic facts, and unsupported assumptions. " +
  'Return {"verdict": "ok"|"concerns", "concerns": string[] (max 5, specific), "contingencyPct": number 0-30, ' +
  '"rejections": [{"id","reason"}] (model-derived findings only, and only if they contradict the facts or are not supported by their quote)}.';

const WRITER_SYS =
  "You are the Proposal Writer for a software house. Write a client-ready proposal in Markdown using ONLY the case file provided. " +
  "Sections: Executive summary; Client requirements; Existing system assessment; Key technical findings; Recommended scope and deliverables (by phase, referencing story ids); " +
  "Effort, timeline and cost (a table with low / likely / high hours, cost and weeks); Risks and mitigations; Assumptions and exclusions; Next steps. " +
  "Cite findings by title and distinguish verified findings from inferred ones. Do not invent numbers, dates, names or technologies. Label the numbers as indicative. Keep the whole proposal under about 1,500 words and always finish every section.";

export async function runPipeline(input: Input, emit: Emit, opts: RunOptions = {}): Promise<void> {
  const deps = opts.deps ?? liveDeps;
  const signal = opts.signal;
  const t = createTracer(emit, "live", opts.now);
  const llm = (maxTokens: number) => ({ maxTokens, signal });
  const check = () => {
    if (signal?.aborted) throw new Error("Assessment cancelled.");
  };
  const since = (t0: number) => Date.now() - t0;

  const parsed = parseRepo(input.repoUrl);
  if (!parsed) throw new Error("Enter a GitHub repo URL like https://github.com/owner/repo.");
  const brief =
    input.brief.trim() || "No brief provided. Assess the codebase and propose a sensible modernization plan.";

  // 1. PLANNER ---------------------------------------------------------------
  t.status("planner", "running", "Reading the brief and planning the inspection");
  let plan = { goals: [] as string[], focus: [] as string[], risks: [] as string[] };
  let planDegraded = false;
  try {
    const out = await deps.askJson(
      PLANNER_SYS + RULES,
      `Repository: ${parsed.owner}/${parsed.repo}\n${untrusted("client_brief", brief)}`,
      PlannerOut,
      llm(800),
    );
    if (out) plan = out;
    else planDegraded = true;
  } catch (err) {
    if (signal?.aborted) throw err;
    planDegraded = true;
  }
  check();
  t.task("planner", `Goals: ${plan.goals.join("; ") || "general assessment"}`);
  t.task("planner", `Focus on paths matching: ${plan.focus.join(", ") || "entry points"}`);
  if (planDegraded) t.status("planner", "needs_review", "Model output unavailable; using a default plan");
  else t.status("planner", "completed", "Inspection plan ready");
  t.handoff("planner", "scout", `Inspect ${parsed.owner}/${parsed.repo}; focus: ${plan.focus.join(", ") || "entry points"}`);

  // 2. SCOUT -----------------------------------------------------------------
  t.status("scout", "running", "Fetching repository facts from GitHub");
  const t0 = Date.now();
  let facts: RepoFacts;
  try {
    facts = await deps.scoutRepo(parsed.owner, parsed.repo, plan.focus, (m) => t.note("scout", m));
  } catch (err) {
    t.status("scout", "failed", err instanceof Error ? err.message : "Could not read the repository");
    throw err;
  }
  check();
  t.tool(
    "scout",
    "GitHub REST API + raw.githubusercontent.com",
    `${parsed.owner}/${parsed.repo}`,
    `${facts.tree.length} files indexed, ${facts.keyFiles.length} sampled, ${facts.manifests.length} manifests, ${facts.commits.length} commits`,
    since(t0),
  );

  const langs = Object.entries(facts.languages)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  const metrics = computeMetrics(facts);
  const depList = parseDeps(facts.manifests);
  const treeSet = new Set(facts.tree.map((x) => x.path));
  const files = new Map<string, string>();
  const fullyRead = new Set<string>();
  facts.keyFiles.forEach((k) => files.set(k.path, k.content));
  facts.manifests.forEach((m) => {
    files.set(m.path, m.content);
    fullyRead.add(m.path);
  });

  const summary: RepoSummary = {
    owner: facts.owner,
    repo: facts.repo,
    url: facts.url,
    branch: facts.branch,
    description: facts.description,
    stars: facts.stars,
    pushedAt: facts.pushedAt,
    languages: langs.slice(0, 5),
    sourceFiles: metrics.sourceFiles,
    testFiles: metrics.testFiles,
    filesTotal: facts.tree.length,
    filesSampled: facts.keyFiles.length,
    depsAnalysed: depList.length,
  };
  t.result("repo", summary);
  t.status("scout", "completed", `${facts.tree.length} files indexed, ${facts.keyFiles.length} sampled`);
  t.handoff("scout", "auditor", `${facts.manifests.length} manifest(s), ${facts.keyFiles.length} sampled files`);
  t.handoff("scout", "quality", "file tree and recent commits");
  t.handoff("scout", "architect", "README, file list and sampled source files");

  // 3. AUDITOR + QUALITY + ARCHITECT (parallel) ---------------------------------
  const auditor = async () => {
    t.status("auditor", "running", "Checking dependencies and scanning for secrets");
    t.tool("auditor", "Manifest parser", `${facts.manifests.length} manifest(s)`, `${depList.length} pinned dependencies`);
    let degraded = false;
    let s = Date.now();
    const vulns = await deps.queryOsv(depList).catch((): VulnPackage[] => {
      degraded = true;
      return [];
    });
    t.tool(
      "auditor",
      "OSV.dev",
      `${Math.min(depList.length, 100)} packages`,
      degraded ? "request failed" : `${vulns.length} packages with known vulnerabilities`,
      since(s),
    );
    s = Date.now();
    const outdated = await deps.checkOutdated(depList).catch(() => {
      degraded = true;
      return { checked: 0, outdated: [] as OutdatedDep[] };
    });
    t.tool(
      "auditor",
      "npm registry",
      `${depList.filter((d) => d.ecosystem === "npm").length} npm packages`,
      `${outdated.outdated.length} of ${outdated.checked} checked are a major version behind`,
      since(s),
    );
    const secrets = scanSecrets([...facts.keyFiles, ...facts.manifests]);
    t.tool(
      "auditor",
      "Secret scanner",
      `${facts.keyFiles.length + facts.manifests.length} sampled files`,
      `${secrets.length} secret-like string(s)`,
    );
    if (degraded) t.status("auditor", "needs_review", "Some external checks failed; results may be incomplete");
    else t.status("auditor", "completed", `${vulns.length} vulnerable packages found`);
    return { vulns, outdated, secrets };
  };

  const quality = async () => {
    t.status("quality", "running", "Measuring tests, CI, activity and file sizes");
    t.tool(
      "quality",
      "Repository metrics",
      "GitHub file tree + recent commits",
      `${metrics.testFiles} test files / ${metrics.sourceFiles} source files; CI ${metrics.hasCI ? "found" : "missing"}; ${metrics.authors} recent authors`,
    );
    t.status("quality", "completed", "Quality metrics computed");
  };

  const architect = async () => {
    t.status("architect", "running", "Mapping the system architecture from sampled files");
    const paths = facts.tree.map((x) => x.path).filter((p) => isSource(p) || /\.(json|ya?ml|toml|md)$/i.test(p));
    const archUser = [
      `Repo: ${facts.owner}/${facts.repo}`,
      `Languages: ${langs.join(", ")}`,
      `Client goals: ${plan.goals.join("; ")}`,
      untrusted("repo_description", facts.description),
      untrusted("readme", facts.readme.slice(0, 1500)),
      untrusted("file_list", paths.slice(0, 150).join("\n")),
      `Files whose content is provided: ${facts.keyFiles.map((k) => k.path).join(", ")}`,
      untrusted("source_files", facts.keyFiles.map((k) => `--- ${k.path}\n${k.content}`).join("\n").slice(0, 14000)),
    ].join("\n\n");

    let out: z.output<typeof ArchitectOut> | null = null;
    try {
      out = await deps.askJson(ARCH_SYS + RULES, archUser, ArchitectOut, llm(4500));
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    if (!out) {
      t.status("architect", "needs_review", "Model output unavailable; architecture not inferred");
      const arch: Architecture = { summary: "The architecture could not be inferred.", components: [], mermaid: "" };
      return { arch, accepted: [] as Finding[], dropped: 0, rounds: 0 };
    }
    t.task("architect", `Proposed ${out.components.length} components and ${out.findings.length} candidate findings`);
    t.handoff("architect", "critic", `${out.findings.length} candidate findings, each with a file and a verbatim quote`);

    // Critic evidence loop: every finding must quote real source text.
    type Check =
      | { kind: "verified"; line: number; snippet: string }
      | { kind: "needFile" | "badPath" | "badQuote" };
    const classify = (f: CandidateFinding): Check => {
      if (!treeSet.has(f.file)) return { kind: "badPath" };
      const c = files.get(f.file);
      if (c === undefined) return { kind: fullyRead.has(f.file) ? "badQuote" : "needFile" };
      const hit = locateQuote(c, f.quote);
      if (hit) return { kind: "verified", ...hit };
      return { kind: !fullyRead.has(f.file) && c.length >= TRUNCATED_AT ? "needFile" : "badQuote" };
    };
    const reason = (k: Check["kind"]) =>
      k === "badPath"
        ? "that file does not exist in the repository"
        : k === "needFile"
          ? "the file could not be read in full to verify the quote"
          : "the quote does not appear in that file";

    const accepted: Finding[] = [];
    let n = 0;
    let pending: CandidateFinding[] = out.findings;
    let dropped = 0;
    let rounds = 0;
    t.status("critic", "running", "Verifying the Architect's findings against real source text");

    for (let round = 0; ; round++) {
      check();
      let results = pending.map((f) => ({ f, c: classify(f) }));
      const need = [...new Set(results.filter((r) => r.c.kind === "needFile").map((r) => r.f.file))].slice(0, MAX_FETCH);
      if (need.length) {
        t.status("critic", "reinvestigating", `${need.length} cited file(s) not read in full. Asking the Scout to fetch them.`);
        t.handoff("critic", "scout", `Fetch for verification: ${need.join(", ")}`);
        t.status("scout", "reinvestigating", `Fetching ${need.length} file(s) for verification`);
        for (const p of need) {
          const s = Date.now();
          const c = await deps.fetchFile(facts, p).catch(() => null);
          t.tool("scout", "raw.githubusercontent.com", p, c === null ? "not available" : `${c.length} characters`, since(s));
          if (c !== null) files.set(p, c);
          fullyRead.add(p);
        }
        t.status("scout", "completed", "Verification files fetched");
        results = pending.map((f) => ({ f, c: classify(f) }));
      }
      for (const { f, c } of results) {
        if (c.kind === "verified" && !accepted.some((a) => a.title === f.title)) {
          accepted.push({
            id: `A${++n}`,
            title: f.title,
            severity: f.severity,
            category: "Code",
            detail: f.detail,
            status: "inferred",
            confidence: "medium",
            tool: "Architect + verified source quote",
            source: "architect",
            file: f.file,
            line: c.line,
            snippet: c.snippet,
            evidenceLabel: `${f.file}:${c.line}`,
            evidenceUrl: `${blobUrl(facts, f.file)}#L${c.line}`,
            recommendation: f.recommendation || undefined,
          });
        }
      }
      const retry = results.filter((r) => r.c.kind !== "verified");
      if (!retry.length) break;
      if (round >= MAX_FIX_ROUNDS) {
        dropped += retry.length;
        break;
      }
      const issues = retry.map((r) => `- "${r.f.title}" (file: ${r.f.file}): ${reason(r.c.kind)}`).join("\n");
      t.status("critic", "needs_review", `${retry.length} finding(s) lack verifiable evidence. Sending back to the Architect (round ${round + 1}).`);
      t.handoff("critic", "architect", issues);
      t.status("architect", "reinvestigating", "Revising findings with the Critic's feedback");
      rounds++;
      let fix: z.output<typeof FixOut> | null = null;
      try {
        fix = await deps.askJson(
          FIX_SYS + RULES,
          [
            `Repo: ${facts.owner}/${facts.repo}`,
            `Critic feedback:\n${issues}`,
            `Files whose content is provided: ${[...files.keys()].filter((p) => !facts.manifests.some((m) => m.path === p)).join(", ")}`,
            untrusted(
              "source_files",
              [...files.entries()]
                .filter(([p]) => !facts.manifests.some((m) => m.path === p))
                .map(([p, c]) => `--- ${p}\n${c.slice(0, 3000)}`)
                .join("\n")
                .slice(0, 16000),
            ),
          ].join("\n\n"),
          FixOut,
          llm(3000),
        );
      } catch (err) {
        if (signal?.aborted) throw err;
      }
      if (!fix || !fix.findings.length) {
        dropped += retry.length;
        break;
      }
      dropped += Math.max(0, retry.length - fix.findings.length);
      pending = fix.findings;
    }

    if (dropped) {
      t.review("critic", `Rejected ${dropped} finding(s): no verifiable evidence after ${rounds} revision round(s).`, "needs_review");
    } else {
      t.review("critic", "All of the Architect's findings were verified against source text.", "completed");
    }
    t.status("critic", "completed", "Evidence checks finished");

    const arch: Architecture = {
      summary: out.summary || "The architecture could not be inferred from the sampled files.",
      components: out.components.map((c) => ({
        name: c.name,
        description: c.description,
        files: c.files.filter((p) => treeSet.has(p)),
      })),
      mermaid: /^\s*(flowchart|graph)\b/.test(out.mermaid) && !/<script|click /i.test(out.mermaid) ? out.mermaid : "",
    };
    t.status("architect", "completed", `${arch.components.length} components mapped, ${accepted.length} verified findings`);
    return { arch, accepted, dropped, rounds };
  };

  const [audit, , archOut] = await Promise.all([auditor(), quality(), architect()]);
  check();

  const health = computeHealth(facts, metrics, audit.vulns, audit.outdated, audit.secrets);
  t.result("health", health);
  let findings: Finding[] = [
    ...deterministicFindings(facts, metrics, audit.vulns, audit.outdated, audit.secrets, () => "tmp"),
    ...archOut.accepted,
  ].sort((a, b) => sevRank(a.severity) - sevRank(b.severity));
  findings.forEach((f, i) => {
    f.id = `F${i + 1}`;
  });
  t.result("architecture", archOut.arch);
  t.result("findings", findings);
  findings
    .filter((f) => f.severity === "critical" || f.severity === "high")
    .slice(0, 12)
    .forEach((f) =>
      t.finding(
        f.source,
        `[${f.severity}] ${f.title}`,
        f.evidenceUrl ? { label: f.evidenceLabel ?? f.title, url: f.evidenceUrl } : undefined,
      ),
    );
  t.handoff("architect", "analyst", `${findings.length} findings and the architecture summary`);

  // 4. REQUIREMENTS ANALYST ----------------------------------------------------
  t.status("analyst", "running", "Comparing the client brief with the assessment");
  const findingIds = new Set(findings.map((f) => f.id));
  let stories: Story[] = [];
  let requirements: Requirements = { assumptions: [], ambiguities: [], exclusions: [] };
  try {
    const out = await deps.askJson(
      ANALYST_SYS + RULES,
      [
        untrusted("client_brief", brief),
        `Repo health ${health.score}/100: ${health.dimensions.map((d) => `${d.name} ${d.score}`).join(", ")}`,
        untrusted(
          "assessment",
          `Findings:\n${findings.slice(0, 12).map((f) => `- ${f.id} [${f.severity}] ${f.title}`).join("\n")}\nArchitecture: ${archOut.arch.summary}`,
        ),
      ].join("\n\n"),
      StoriesOut,
      llm(3500),
    );
    if (out) {
      stories = out.stories.map((s, i) => ({
        id: `S${i + 1}`,
        title: s.title,
        description: s.description,
        acceptance: s.acceptance,
        area: s.area,
        size: s.size,
        phase: s.phase,
        addresses: s.findingIds.filter((id) => findingIds.has(id)),
        source: "model" as const,
      }));
      requirements = { assumptions: out.assumptions, ambiguities: out.ambiguities, exclusions: out.exclusions };
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  if (!stories.length) {
    stories = fallbackStories(findings, brief);
    t.status("analyst", "needs_review", "Model output unavailable; built stories from the findings");
  } else {
    t.task("analyst", `${stories.length} stories, ${requirements.ambiguities.length} ambiguities, ${requirements.assumptions.length} assumptions`);
    t.status("analyst", "completed", `${stories.length} user stories written`);
  }
  t.handoff("analyst", "estimator", `${stories.length} stories with sizes and phases`);

  // 5. ESTIMATOR (deterministic) -------------------------------------------------
  t.status("estimator", "running", "Calculating three-point estimates from story sizes and repo health");
  let est = estimate(stories, health);
  t.tool(
    "estimator",
    "Deterministic estimator",
    `${stories.length} stories, health ${health.score}/100`,
    `${est.totals.optimistic}-${est.totals.pessimistic} h (likely ${est.totals.likely}), risk +${Math.round(est.riskFactor * 100)}%`,
  );
  t.result("stories", stories);
  t.result("requirements", requirements);
  t.result("estimate", est);
  t.status("estimator", "completed", "First estimate ready");
  t.handoff("estimator", "critic", "stories and estimate for review");

  // 6. CRITIC (challenge review) --------------------------------------------------
  t.status("critic", "running", "Challenging the findings, stories and estimate");
  let review: z.output<typeof CriticOut> | null = null;
  try {
    review = await deps.askJson(
      CRITIC_SYS + RULES,
      [
        `Health ${health.score}/100; ${metrics.testFiles} test files, ${metrics.sourceFiles} source files, CI ${metrics.hasCI ? "present" : "absent"}`,
        untrusted(
          "findings",
          findings
            .slice(0, 14)
            .map((f) => `- ${f.id} [${f.severity}] (${f.source === "architect" ? "model-derived" : "tool-verified"}) ${f.title}${f.snippet ? ` | quote: ${f.snippet}` : ""}`)
            .join("\n"),
        ),
        `Stories:\n${stories.map((s) => `- ${s.id} ${s.title} (${s.size}, ${s.area})`).join("\n")}`,
        `Estimate: ${est.totals.optimistic}/${est.totals.likely}/${est.totals.pessimistic} hours (optimistic/likely/pessimistic)`,
      ].join("\n\n"),
      CriticOut,
      llm(1500),
    );
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  let concerns: string[] = [];
  let contingency = 0;
  let rejected = 0;
  if (review) {
    concerns = review.concerns;
    contingency = review.contingencyPct;
    const modelIds = new Set(findings.filter((f) => f.source === "architect").map((f) => f.id));
    const removed = new Set<string>();
    for (const r of review.rejections) {
      if (modelIds.has(r.id) && !removed.has(r.id)) {
        removed.add(r.id);
        rejected++;
        t.review("critic", `Rejected ${r.id}: ${r.reason || "not supported by its evidence"}`, "needs_review");
      }
    }
    if (removed.size) {
      findings = findings.filter((f) => !removed.has(f.id));
      stories = stories.map((s) => ({ ...s, addresses: s.addresses?.filter((id) => !removed.has(id)) }));
      t.result("findings", findings);
      t.result("stories", stories);
    }
    concerns.forEach((c) => t.review("critic", `Concern: ${c}`));
  } else {
    t.status("critic", "needs_review", "Model review unavailable; the evidence checks above still applied");
  }
  if (contingency > 0) {
    t.handoff("critic", "estimator", `Add ${contingency}% contingency`);
    t.status("estimator", "reinvestigating", `Re-estimating with ${contingency}% contingency`);
    est = estimate(stories, health, contingency);
    t.tool(
      "estimator",
      "Deterministic estimator",
      `${stories.length} stories, +${contingency}% contingency`,
      `${est.totals.optimistic}-${est.totals.pessimistic} h (likely ${est.totals.likely})`,
    );
    t.result("estimate", est);
    t.status("estimator", "completed", "Final estimate ready");
  }
  t.result("critic", {
    verdict: concerns.length || contingency || archOut.dropped + rejected ? "concerns" : "ok",
    concerns,
    droppedFindings: archOut.dropped + rejected,
    rounds: archOut.rounds,
  });
  if (review) t.status("critic", "completed", concerns.length ? `${concerns.length} concern(s) raised` : "No major concerns");
  t.handoff("critic", "writer", "reviewed case file");

  // 7. PROPOSAL WRITER -------------------------------------------------------------
  t.status("writer", "running", "Writing the client proposal");
  const ctx: ProposalCtx = {
    brief,
    repo: summary,
    health,
    architecture: archOut.arch,
    findings,
    stories,
    requirements,
    estimate: est,
    concerns,
  };
  let proposal = "";
  try {
    proposal = await deps.ask(
      WRITER_SYS + RULES,
      untrusted(
        "case_file",
        JSON.stringify({
          client_brief: brief,
          repo: `${facts.owner}/${facts.repo}`,
          coverage: { files_total: summary.filesTotal, files_read: summary.filesSampled, deps_checked: summary.depsAnalysed },
          health,
          architecture: archOut.arch.summary,
          findings: findings.slice(0, 12).map((f) => ({ severity: f.severity, status: f.status, title: f.title, evidence: f.evidenceUrl })),
          stories: stories.map((s) => ({ id: s.id, title: s.title, phase: s.phase, size: s.size, acceptance: s.acceptance })),
          requirements,
          estimate: {
            hours: est.totals,
            cost_usd: est.cost,
            weeks: est.weeks,
            team: est.teamSize,
            assumptions: est.assumptions,
            risk_drivers: est.drivers,
          },
          critic_concerns: concerns,
        }),
      ),
      llm(4500),
    );
  } catch (err) {
    if (signal?.aborted) throw err;
  }
  if (proposal.trim().length < 300) {
    proposal = buildProposal(ctx);
    t.status("writer", "needs_review", "Model output unavailable; built the proposal from a deterministic template");
  } else {
    t.status("writer", "completed", "Proposal ready");
  }
  t.result("proposal", proposal);
}
