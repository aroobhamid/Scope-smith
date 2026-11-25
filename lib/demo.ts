import data from "./demo-nodegoat.json";
import { estimate } from "./estimate";
import { createTracer } from "./trace";
import type {
  Architecture,
  Emit,
  Finding,
  Health,
  RepoSummary,
  Requirements,
  Story,
} from "./types";

/**
 * Demo mode: replays a pre-recorded run with no LLM and no network.
 * - Real: repo facts, health score, vulnerability findings and evidence links
 *   (recorded from OWASP/NodeGoat), plus the estimate arithmetic (computed live).
 * - Sample: architecture, user stories, Critic notes and proposal text are hand-written
 *   illustrations, NOT model output. Every trace event carries source "demo" and the UI labels it.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DEMO_BRIEF =
  "The client runs this application on a single on-prem server. They want to move to cloud hosting, add a mobile app for customers, and fix security and performance problems before their next audit.";

const depsAnalysed = Number(/Parsed (\d+)/.exec(data.logs.auditor[0])?.[1] ?? 0);

const repo: RepoSummary = {
  ...(data.repo as unknown as Omit<RepoSummary, "branch" | "filesTotal" | "filesSampled" | "depsAnalysed">),
  branch: "master",
  filesTotal: data.treeCount,
  filesSampled: data.keyFilePaths.length,
  depsAnalysed,
};
const health = data.health as unknown as Health;

// Recorded findings pre-date the evidence fields; they are tool-proved, so map them as verified.
const findings: Finding[] = (data.findings as unknown as Partial<Finding>[]).map((f) => ({
  ...(f as Finding),
  status: f.status ?? "verified",
  confidence: f.confidence ?? "high",
  tool: f.tool ?? (f.category === "Security" ? "OSV.dev" : "Repository metrics (GitHub tree and commits)"),
}));

const architecture: Architecture = {
  summary:
    "A server-rendered Node.js/Express monolith. server.js wires up route handlers, which call data-access objects that talk to MongoDB, and render HTML views.",
  components: [
    { name: "Express server", description: "Entry point: middleware, sessions and routing setup.", files: ["server.js", "config/config.js"] },
    { name: "Route handlers", description: "One handler per feature: contributions, benefits, memos, profile, research and sessions.", files: ["app/routes/index.js", "app/routes/contributions.js", "app/routes/session.js", "app/routes/profile.js"] },
    { name: "Data access layer", description: "DAO modules that read and write MongoDB collections.", files: ["app/data/user-dao.js", "app/data/contributions-dao.js", "app/data/memos-dao.js"] },
    { name: "HTML views", description: "Server-side rendered templates for each page.", files: ["app/views/layout.html", "app/views/dashboard.html", "app/views/login.html"] },
  ],
  mermaid: `flowchart TD
  Browser["Browser"] --> Server["server.js (Express)"]
  Server --> Config["config/config.js"]
  Server --> Routes["Route handlers (app/routes)"]
  Routes --> DAO["Data access (app/data)"]
  DAO --> Mongo[("MongoDB")]
  Routes --> Views["HTML views (app/views)"]
  Views --> Browser`,
};

const secIds = findings.filter((f) => f.category === "Security").map((f) => f.id);

const stories: Story[] = [
  { id: "S1", title: "Upgrade vulnerable dependencies", description: "Upgrade packages with known critical and high vulnerabilities and fix breakages.", acceptance: ["No critical or high advisories remain in the dependency scan", "App passes smoke tests after upgrade"], area: "security", size: "M", phase: "foundation", addresses: secIds.slice(0, 6), source: "model" },
  { id: "S2", title: "Fix injection and access-control weaknesses in route handlers", description: "Review and harden request handling in the main routes before the audit.", acceptance: ["Inputs validated on all state-changing routes", "Authorization checked per resource"], area: "security", size: "L", phase: "foundation", source: "model" },
  { id: "S3", title: "Automate build, test and dependency scanning in CI", description: "Run tests and a vulnerability scan on every pull request.", acceptance: ["CI runs on each pull request", "Failing scan blocks merge"], area: "devops", size: "M", phase: "foundation", source: "model" },
  { id: "S4", title: "Containerise and migrate to cloud hosting", description: "Package the app and deploy it to a managed cloud environment.", acceptance: ["App runs from a container image", "Staging environment mirrors production"], area: "migration", size: "XL", phase: "build", source: "model" },
  { id: "S5", title: "Move MongoDB to a managed database with backups", description: "Migrate data with a rehearsed cutover and automated backups.", acceptance: ["Backup and restore tested", "Cutover rehearsed in staging"], area: "migration", size: "L", phase: "build", source: "model" },
  { id: "S6", title: "Expose a versioned REST API for the mobile app", description: "Add token-based API endpoints for the features customers need.", acceptance: ["API documented", "Authenticated and rate-limited"], area: "feature", size: "L", phase: "build", source: "model" },
  { id: "S7", title: "Build the customer mobile app", description: "Build the first release of the mobile client on the new API.", acceptance: ["Login and core flows work on iOS and Android", "Published to test channels"], area: "feature", size: "XL", phase: "build", source: "model" },
  { id: "S8", title: "Baseline and improve performance", description: "Measure key pages, fix the worst bottlenecks and load test.", acceptance: ["Performance baseline recorded", "Agreed targets met under load test"], area: "performance", size: "M", phase: "launch", source: "model" },
  { id: "S9", title: "Roll out, monitor and hand over", description: "Production cutover, monitoring and documentation for the client's team.", acceptance: ["Monitoring and alerts live", "Runbook delivered"], area: "docs", size: "M", phase: "launch", source: "model" },
];

const requirements: Requirements = {
  assumptions: ["The client provides cloud account access and a staging environment.", "Existing data can be migrated with a short downtime window."],
  ambiguities: ["Which mobile platforms are required (iOS, Android or both)?", "Are there offline requirements for the mobile app?"],
  exclusions: ["Redesign of the existing user interface.", "Third-party licence costs."],
};

const concerns = [
  "The mobile app scope is vague (platforms, offline use, authentication), so S7 is the largest uncertainty.",
  "Several dependencies are far behind their current versions, so upgrades in S1 may force code changes beyond the estimate.",
  "Data migration needs a rehearsed cutover and downtime plan; make sure S5 includes a dress rehearsal.",
];

export async function runDemo(emit: Emit): Promise<void> {
  const t = createTracer(emit, "demo");
  const pause = (ms = 450) => sleep(ms);

  t.status("planner", "running", "Reading the brief and planning the inspection");
  await pause(700);
  t.task("planner", `Brief: ${DEMO_BRIEF.slice(0, 80)}…`);
  t.task("planner", "Goals: move to the cloud; add a mobile app; fix security and performance before the audit");
  t.status("planner", "completed", "Inspection plan ready (sample)");
  t.handoff("planner", "scout", "Inspect OWASP/NodeGoat; focus: routes, auth, data, config");
  await pause();

  t.status("scout", "running", "Fetching repository facts from GitHub");
  await pause(600);
  data.logs.scout.forEach((l) => t.note("scout", l));
  t.tool("scout", "GitHub REST API + raw.githubusercontent.com", "OWASP/NodeGoat", `${data.treeCount} files indexed, ${data.keyFilePaths.length} sampled (recorded)`);
  t.result("repo", repo);
  t.status("scout", "completed", `${data.treeCount} files indexed, ${data.keyFilePaths.length} sampled`);
  t.handoff("scout", "auditor", "manifests and sampled files");
  t.handoff("scout", "quality", "file tree and commits");
  t.handoff("scout", "architect", "README, file list and sampled source files");
  await pause();

  t.status("auditor", "running", "Checking dependencies and scanning for secrets");
  await pause(600);
  t.tool("auditor", "Manifest parser", "1 manifest", data.logs.auditor[0]);
  t.tool("auditor", "OSV.dev", `${depsAnalysed} packages`, data.logs.auditor[1]);
  t.status("auditor", "completed", "Vulnerable packages found (recorded)");
  await pause(300);

  t.status("quality", "running", "Measuring tests, CI, activity and file sizes");
  await pause(500);
  t.tool("quality", "Repository metrics", "GitHub file tree + recent commits", data.logs.quality[0]);
  t.result("health", health);
  t.status("quality", "completed", "Quality metrics computed");
  await pause(300);

  t.status("architect", "running", "Mapping the system architecture from sampled files");
  await pause(800);
  t.task("architect", "Sample output: component map built from the real file tree");
  t.result("architecture", architecture);
  t.result("findings", findings);
  findings
    .filter((f) => f.severity === "critical" || f.severity === "high")
    .slice(0, 6)
    .forEach((f) => t.finding(f.source, `[${f.severity}] ${f.title}`, f.evidenceUrl ? { label: f.evidenceLabel ?? f.title, url: f.evidenceUrl } : undefined));
  t.status("architect", "completed", `${architecture.components.length} components mapped (sample)`);
  t.handoff("architect", "analyst", `${findings.length} findings and the architecture summary`);
  await pause();

  t.status("analyst", "running", "Comparing the client brief with the assessment");
  await pause(700);
  t.task("analyst", `${stories.length} sample user stories drafted`);
  t.status("analyst", "completed", `${stories.length} user stories written (sample)`);
  t.handoff("analyst", "estimator", "stories with sizes and phases");
  await pause();

  t.status("estimator", "running", "Calculating three-point estimates from story sizes and repo health");
  await pause(500);
  let est = estimate(stories, health);
  t.tool("estimator", "Deterministic estimator", `${stories.length} stories, health ${health.score}/100`, `${est.totals.optimistic}-${est.totals.pessimistic} h (likely ${est.totals.likely})`);
  t.result("stories", stories);
  t.result("requirements", requirements);
  t.result("estimate", est);
  t.status("estimator", "completed", "First estimate ready (live arithmetic)");
  t.handoff("estimator", "critic", "stories and estimate for review");
  await pause();

  t.status("critic", "running", "Challenging the findings, stories and estimate");
  await pause(700);
  for (const c of concerns) {
    t.review("critic", `Concern (sample): ${c}`);
    await pause(300);
  }
  t.handoff("critic", "estimator", "Add 10% contingency");
  t.status("estimator", "reinvestigating", "Re-estimating with 10% contingency");
  await pause(500);
  est = estimate(stories, health, 10);
  t.tool("estimator", "Deterministic estimator", `${stories.length} stories, +10% contingency`, `${est.totals.optimistic}-${est.totals.pessimistic} h (likely ${est.totals.likely})`);
  t.result("estimate", est);
  t.status("estimator", "completed", "Final estimate ready");
  t.result("critic", { verdict: "concerns", concerns, droppedFindings: 0, rounds: 0 });
  t.status("critic", "completed", `${concerns.length} concerns raised (sample)`);
  t.handoff("critic", "writer", "reviewed case file");
  await pause();

  t.status("writer", "running", "Writing the client proposal");
  await pause(900);
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  const top = findings.slice(0, 3).map((f) => `- **${f.title}** (${f.severity})`).join("\n");
  const proposal = `# Modernization proposal: ${repo.owner}/${repo.repo}

> Sample proposal text for the demo. Numbers come from the recorded audit and the live estimator.

## Executive summary
The application is a server-rendered Node.js monolith with a repository health score of **${health.score}/100**. We propose a three-phase programme to harden it, move it to managed cloud hosting and deliver a customer mobile app.

## Client requirements
${DEMO_BRIEF}

## Existing system assessment
${health.dimensions.map((d) => `- **${d.name}: ${d.score}/100**, ${d.note}`).join("\n")}

${architecture.summary}

Coverage: ${repo.filesSampled} of ${repo.filesTotal} files were read, and ${repo.depsAnalysed} dependencies were checked.

## Key technical findings
${top}

## Recommended scope and deliverables
- **Foundation:** S1 dependency upgrades, S2 route-handler hardening, S3 CI with scanning.
- **Build:** S4 containerisation and cloud migration, S5 managed database, S6 mobile API, S7 mobile app.
- **Launch:** S8 performance work, S9 rollout, monitoring and handover.

## Effort, timeline and cost
${est.teamSize} engineers, about **${est.weeks.low}–${est.weeks.high} weeks** (likely ${est.weeks.likely}).

| Scenario | Hours | Cost | Weeks |
|---|---|---|---|
| Low | ${est.totals.optimistic} | ${usd(est.cost.low)} | ${est.weeks.low} |
| Likely | ${est.totals.likely} | ${usd(est.cost.likely)} | ${est.weeks.likely} |
| High | ${est.totals.pessimistic} | ${usd(est.cost.high)} | ${est.weeks.high} |

## Risks and mitigations
${concerns.map((c) => `- ${c}`).join("\n")}

## Assumptions and exclusions
${[...requirements.assumptions, ...est.assumptions].map((a) => `- ${a}`).join("\n")}

Exclusions:
${requirements.exclusions.map((a) => `- ${a}`).join("\n")}

## Next steps
Agree scope in a short discovery phase, confirm the mobile app requirements, then start the foundation phase.
`;
  t.result("proposal", proposal);
  t.status("writer", "completed", "Proposal ready (sample)");
}
