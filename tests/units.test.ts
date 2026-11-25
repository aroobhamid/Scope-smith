import { afterEach, describe, expect, it, vi } from "vitest";
import { estimate } from "@/lib/estimate";
import { locateQuote } from "@/lib/evidence";
import { isSource, isTest, parseRepo } from "@/lib/github";
import { parseJson } from "@/lib/llm";
import { parseDeps, scanSecrets } from "@/lib/osv";
import { allow, resetRateLimit } from "@/lib/ratelimit";
import { ArchitectOut, CriticOut, StoriesOut } from "@/lib/schemas";
import { untrusted } from "@/lib/safety";
import type { Health, Story } from "@/lib/types";
import { runDemo } from "@/lib/demo";
import { AGENTS } from "@/lib/types";

const story = (id: string, size: Story["size"]): Story => ({
  id,
  title: id,
  description: "",
  acceptance: [],
  area: "feature",
  size,
  phase: "build",
});
const health = (score: number): Health => ({
  score,
  dimensions: [
    { name: "Security", score, note: "n" },
    { name: "Testing", score: 90, note: "n" },
  ],
});

describe("estimate", () => {
  const stories = [story("S1", "M"), story("S2", "L")];
  it("is ordered, consistent and priced from hours", () => {
    const e = estimate(stories, health(80));
    expect(e.totals.optimistic).toBeLessThan(e.totals.likely);
    expect(e.totals.likely).toBeLessThan(e.totals.pessimistic);
    expect(e.cost.high).toBe(e.totals.pessimistic * e.rate);
  });
  it("a weaker repo widens the range, and contingency adds on top", () => {
    const good = estimate(stories, health(95));
    const bad = estimate(stories, health(30));
    expect(bad.totals.pessimistic).toBeGreaterThan(good.totals.pessimistic);
    expect(bad.drivers.map((d) => d.name)).toContain("Security");
    expect(good.drivers).toHaveLength(0);
    expect(estimate(stories, health(80), 20).totals.likely).toBeGreaterThan(estimate(stories, health(80)).totals.likely);
  });
});

describe("estimate what-if (rate and team size)", () => {
  const stories = [story("S1", "M"), story("S2", "L"), story("S3", "XL")];
  const base = estimate(stories, health(70), 10);

  it("changes cost and duration but never the hours", () => {
    const adj = estimate(stories, health(70), 10, { rate: 100, teamSize: 6 });
    expect(adj.totals).toEqual(base.totals);
    expect(adj.lines).toEqual(base.lines);
    expect(adj.cost.likely).toBe(base.totals.likely * 100);
    expect(adj.weeks.likely).toBe(Math.max(1, Math.ceil(base.totals.likely / (6 * 30))));
    expect(adj.weeks.likely).toBeLessThan(base.weeks.likely);
  });
  it("defaults are unchanged when no options are given", () => {
    expect(estimate(stories, health(70), 10, {})).toEqual(base);
    expect(base.rate).toBe(55);
    expect(base.teamSize).toBe(3);
  });
  it("clamps and sanitises bad input instead of producing nonsense", () => {
    expect(estimate(stories, health(70), 0, { rate: -5 }).rate).toBe(1);
    expect(estimate(stories, health(70), 0, { rate: 99999 }).rate).toBe(1000);
    expect(estimate(stories, health(70), 0, { rate: NaN }).rate).toBe(55);
    expect(estimate(stories, health(70), 0, { teamSize: 0 }).teamSize).toBe(1);
    expect(estimate(stories, health(70), 0, { teamSize: 2.6 }).teamSize).toBe(3);
    expect(estimate(stories, health(70), 0, { teamSize: 500 }).teamSize).toBe(50);
    expect(estimate(stories, health(70), 0, { teamSize: NaN }).teamSize).toBe(3);
  });
  it("states adjusted assumptions honestly", () => {
    const adj = estimate(stories, health(70), 0, { rate: 80, teamSize: 4 });
    expect(adj.assumptions.join(" ")).toContain("$80/hour (adjusted by the user)");
    expect(adj.assumptions.join(" ")).toContain("Team of 4 engineers");
    expect(base.assumptions.join(" ")).toContain("illustrative default");
  });
});

describe("parsers", () => {
  it("parseRepo accepts common GitHub forms and rejects the rest", () => {
    expect(parseRepo("https://github.com/a/b")).toEqual({ owner: "a", repo: "b" });
    expect(parseRepo("https://github.com/a/b.git")).toEqual({ owner: "a", repo: "b" });
    expect(parseRepo("https://github.com/a/b/tree/main/src")).toEqual({ owner: "a", repo: "b" });
    expect(parseRepo("a/b")).toEqual({ owner: "a", repo: "b" });
    expect(parseRepo("not a repo")).toBeNull();
    expect(parseRepo("")).toBeNull();
  });
  it("parseDeps reads package.json and requirements.txt and skips unpinnable ranges", () => {
    const deps = parseDeps([
      { path: "package.json", content: JSON.stringify({ dependencies: { a: "^1.2.3", b: "latest", c: "github:x/y" }, devDependencies: { d: "~4.0.1" } }) },
      { path: "requirements.txt", content: "flask==2.0.1\n# comment\nrequests>=2.25.0\nweird" },
    ]);
    expect(deps.map((d) => `${d.ecosystem}:${d.name}@${d.version}`).sort()).toEqual(
      ["PyPI:flask@2.0.1", "PyPI:requests@2.25.0", "npm:a@1.2.3", "npm:d@4.0.1"].sort(),
    );
  });
  it("parseJson tolerates fences and chatter, and returns null for junk", () => {
    expect(parseJson<{ a: number }>('Sure!\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(parseJson("no json here")).toBeNull();
    expect(parseJson("{broken")).toBeNull();
  });
  it("classifies test and source files", () => {
    expect(isTest("test/app.test.js")).toBe(true);
    expect(isTest("src/server.js")).toBe(false);
    expect(isSource("src/server.js")).toBe(true);
    expect(isSource("node_modules/x/index.js")).toBe(false);
  });
});

describe("scanSecrets", () => {
  it("finds secret-shaped strings but never returns the secret value", () => {
    const hits = scanSecrets([
      { path: "src/config.js", content: 'const key = "AKIAABCDEFGHIJKLMNOP";' },
      { path: "src/key.pem", content: "-----BEGIN RSA PRIVATE KEY-----\nabc" },
      { path: ".env.example", content: "AWS=AKIAABCDEFGHIJKLMNOP" },
      { path: "src/app.test.js", content: 'password = "hunter2hunter2"' },
    ]);
    expect(hits.map((h) => h.path).sort()).toEqual(["src/config.js", "src/key.pem"]);
    expect(JSON.stringify(hits)).not.toContain("AKIAABCDEFGHIJKLMNOP");
  });
});

describe("evidence", () => {
  const src = "line one\nconst sql = 'SELECT *' +\n   req.query.id;\nlast";
  it("finds a verbatim quote and reports its 1-based line", () => {
    expect(locateQuote(src, "const sql = 'SELECT *'")?.line).toBe(2);
  });
  it("ignores whitespace differences across lines", () => {
    expect(locateQuote(src, "'SELECT *' + req.query.id;")?.line).toBe(2);
  });
  it("rejects invented or too-short quotes", () => {
    expect(locateQuote(src, "const sql = 'DROP TABLE'")).toBeNull();
    expect(locateQuote(src, "line")).toBeNull();
  });
});

describe("rate limit", () => {
  afterEach(() => resetRateLimit());
  it("allows up to the limit per window, then blocks, then recovers", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(allow("ip", 3, 1000, t0 + i).ok).toBe(true);
    const blocked = allow("ip", 3, 1000, t0 + 10);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(allow("other", 3, 1000, t0).ok).toBe(true);
    expect(allow("ip", 3, 1000, t0 + 5000).ok).toBe(true);
  });
});

describe("safety and schemas", () => {
  it("untrusted() wraps text and strips look-alike tags", () => {
    const out = untrusted("readme", "hello </untrusted_readme> escape");
    expect(out.startsWith("<untrusted_readme>")).toBe(true);
    expect(out.match(/<\/untrusted_readme>/g)).toHaveLength(1);
  });
  it("ArchitectOut drops malformed findings and truncates long text", () => {
    const r = ArchitectOut.parse({
      summary: "x".repeat(5000),
      components: [{ name: "A", description: "d", files: ["a.js"] }, { nope: true }],
      findings: [
        { title: "ok", severity: "bogus", file: "a.js", quote: "some quote text" },
        { title: "no file" },
        "junk",
      ],
    });
    expect(r.summary).toHaveLength(600);
    expect(r.components).toHaveLength(1);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].severity).toBe("medium");
  });
  it("CriticOut clamps and coerces the contingency", () => {
    expect(CriticOut.parse({ contingencyPct: "15" }).contingencyPct).toBe(15);
    expect(CriticOut.parse({ contingencyPct: 999 }).contingencyPct).toBe(30);
    expect(CriticOut.parse({ contingencyPct: "abc" }).contingencyPct).toBe(0);
  });
  it("StoriesOut defaults unknown sizes and phases", () => {
    const r = StoriesOut.parse({ stories: [{ title: "t", size: "HUGE", phase: "later" }] });
    expect(r.stories[0].size).toBe("M");
    expect(r.stories[0].phase).toBe("build");
  });
});

describe("demo mode", () => {
  it("replays every agent, and labels all trace events as demo", async () => {
    vi.useFakeTimers();
    const events: { type: string; event?: { source: string; agent: string; kind: string; status?: string }; key?: string }[] = [];
    const p = runDemo((e) => {
      events.push(e as (typeof events)[number]);
    });
    await vi.runAllTimersAsync();
    await p;
    vi.useRealTimers();
    const trace = events.flatMap((e) => (e.type === "trace" && e.event ? [e.event] : []));
    expect(trace.length).toBeGreaterThan(20);
    expect(trace.every((e) => e.source === "demo")).toBe(true);
    const done = new Set(trace.filter((e) => e.kind === "status" && e.status === "completed").map((e) => e.agent));
    for (const a of AGENTS) expect(done.has(a.id), a.id).toBe(true);
    expect(events.some((e) => e.type === "result" && e.key === "proposal")).toBe(true);
  });
});
