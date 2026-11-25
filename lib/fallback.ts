import type {
  Architecture,
  Estimate,
  Finding,
  Health,
  RepoSummary,
  Requirements,
  Story,
} from "./types";

/** Deterministic user stories, used only when the model returns nothing usable. */
export function fallbackStories(findings: Finding[], brief: string): Story[] {
  const out: Story[] = [];
  const add = (s: Omit<Story, "id" | "source">) =>
    out.push({ id: `S${out.length + 1}`, source: "fallback", ...s });
  const sizeFor = (n: number): Story["size"] => (n <= 2 ? "M" : n <= 6 ? "L" : "XL");
  const ids = (list: Finding[]) => list.map((f) => f.id).slice(0, 6);

  const sec = findings.filter((f) => f.category === "Security");
  const deps = findings.filter((f) => f.category === "Dependencies");
  const quality = findings.filter((f) => ["Testing", "DevOps"].includes(f.category));

  add({
    title: "Discovery and architecture review",
    description: "Confirm scope, access and architecture with the client's team before committing.",
    acceptance: ["Scope and assumptions agreed in writing", "Environments and access confirmed"],
    area: "docs",
    size: "S",
    phase: "foundation",
  });
  if (sec.length)
    add({
      title: "Remediate security findings",
      description: `Fix ${sec.length} security finding(s), starting with the most severe.`,
      acceptance: ["No critical or high findings remain in a repeat scan", "Affected packages upgraded or replaced"],
      area: "security",
      size: sizeFor(sec.length),
      phase: "foundation",
      addresses: ids(sec),
    });
  if (deps.length)
    add({
      title: "Bring dependencies up to date",
      description: "Upgrade outdated dependencies and fix resulting breakage.",
      acceptance: ["No dependency is two or more major versions behind", "Test suite passes after upgrade"],
      area: "refactor",
      size: sizeFor(deps.length),
      phase: "foundation",
      addresses: ids(deps),
    });
  if (quality.length)
    add({
      title: "Add automated tests and CI",
      description: "Introduce tests and a CI pipeline so later changes are safe.",
      acceptance: ["CI runs on every pull request", "Critical paths covered by automated tests"],
      area: "testing",
      size: sizeFor(quality.length),
      phase: "foundation",
      addresses: ids(quality),
    });
  add({
    title: "Deliver the client brief",
    description: brief.slice(0, 240),
    acceptance: ["Requirements from the brief delivered and accepted"],
    area: "feature",
    size: "L",
    phase: "build",
  });
  add({
    title: "Roll out and hand over",
    description: "Production rollout, monitoring and documentation for the client's team.",
    acceptance: ["Monitoring live", "Runbook delivered"],
    area: "docs",
    size: "M",
    phase: "launch",
  });
  return out;
}

export type ProposalCtx = {
  brief: string;
  repo: RepoSummary;
  health: Health;
  architecture?: Architecture;
  findings: Finding[];
  stories: Story[];
  requirements: Requirements;
  estimate: Estimate;
  concerns: string[];
};

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const list = (items: string[], empty: string) =>
  items.length ? items.map((i) => `- ${i}`).join("\n") : `- ${empty}`;

/** Deterministic proposal. Used when the Proposal Writer model call fails, and as the structural reference. */
export function buildProposal(c: ProposalCtx): string {
  const e = c.estimate;
  const top = c.findings.slice(0, 8).map((f) => {
    const link = f.evidenceUrl ? ` ([evidence](${f.evidenceUrl}))` : "";
    return `**${f.title}** (${f.severity}, ${f.status})${link}`;
  });
  const phase = (p: Story["phase"]) =>
    c.stories
      .filter((s) => s.phase === p)
      .map((s) => `**${s.id} ${s.title}**: ${s.description}`);

  return `# Modernization proposal: ${c.repo.owner}/${c.repo.repo}

## Executive summary
We assessed the repository and found an overall health score of **${c.health.score}/100**. This proposal sets out the recommended scope, effort and risks. Figures are indicative and should be confirmed in a short discovery phase.

## Client requirements
${c.brief}

${c.requirements.ambiguities.length ? `Open questions:\n${list(c.requirements.ambiguities, "None")}` : ""}

## Existing system assessment
${c.health.dimensions.map((d) => `- **${d.name}: ${d.score}/100**: ${d.note}`).join("\n")}

${c.architecture?.summary ?? ""}

Coverage: ${c.repo.filesSampled} of ${c.repo.filesTotal} files were read, and ${c.repo.depsAnalysed} dependencies were checked.

## Key technical findings
${list(top, "No findings were recorded.")}

## Recommended scope and deliverables
### Foundation
${list(phase("foundation"), "None")}
### Build
${list(phase("build"), "None")}
### Launch
${list(phase("launch"), "None")}

## Effort, timeline and cost
| Scenario | Hours | Cost | Weeks |
|---|---|---|---|
| Low | ${e.totals.optimistic} | ${usd(e.cost.low)} | ${e.weeks.low} |
| Likely | ${e.totals.likely} | ${usd(e.cost.likely)} | ${e.weeks.likely} |
| High | ${e.totals.pessimistic} | ${usd(e.cost.high)} | ${e.weeks.high} |

Team of ${e.teamSize} engineers. Risk factor from repository health: +${Math.round(e.riskFactor * 100)}%.

## Risks and mitigations
${list(c.concerns, "No additional risks were raised by the Critic.")}
${list(e.drivers.map((d) => `${d.name} scored ${d.score}/100: ${d.note}`), "No health dimension is below the risk threshold.")}

## Assumptions and exclusions
${list([...c.requirements.assumptions, ...e.assumptions], "None")}

Exclusions:
${list(c.requirements.exclusions, "Anything not listed under scope is excluded.")}

## Next steps
Agree scope in a short discovery phase, confirm open questions, then begin the foundation phase.
`;
}
