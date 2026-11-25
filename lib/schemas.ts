import { z } from "zod";

/**
 * Output contracts for each model-backed agent. Parsing is lenient on size and
 * strict on shape: long strings/lists are truncated, malformed list items are dropped.
 */
const text = (max: number) => z.string().transform((s) => s.trim().slice(0, max));

const strList = (max: number, len: number) =>
  z
    .array(z.string())
    .default([])
    .transform((a) => a.map((s) => s.trim().slice(0, len)).filter(Boolean).slice(0, max));

function lenient<S extends z.ZodType>(item: S, max: number) {
  return z
    .array(z.unknown())
    .default([])
    .transform((a) =>
      a
        .flatMap((x) => {
          const r = item.safeParse(x);
          return r.success ? [r.data as z.output<S>] : [];
        })
        .slice(0, max),
    );
}

const severity = z.enum(["critical", "high", "medium", "low"]).catch("medium");

export const PlannerOut = z.object({
  goals: strList(5, 200),
  focus: strList(6, 40),
  risks: strList(4, 200),
});

const findingItem = z.object({
  title: text(160).refine((s) => s.length > 0),
  severity,
  detail: text(500).default(""),
  file: text(300).refine((s) => s.length > 0),
  quote: text(240).refine((s) => s.length > 0),
  recommendation: text(300).default(""),
});

export type CandidateFinding = z.output<typeof findingItem>;

const componentItem = z.object({
  name: text(60).refine((s) => s.length > 0),
  description: text(300).default(""),
  files: strList(8, 300),
});

export const ArchitectOut = z.object({
  summary: text(600).default(""),
  components: lenient(componentItem, 8),
  mermaid: text(2000).default(""),
  findings: lenient(findingItem, 6),
});

export const FixOut = z.object({ findings: lenient(findingItem, 6) });

const storyItem = z.object({
  id: text(10).default(""),
  title: text(140).refine((s) => s.length > 0),
  description: text(400).default(""),
  acceptance: strList(4, 200),
  area: text(30).default("feature"),
  size: z.enum(["S", "M", "L", "XL"]).catch("M"),
  phase: z.enum(["foundation", "build", "launch"]).catch("build"),
  findingIds: strList(6, 10),
});

export const StoriesOut = z.object({
  stories: lenient(storyItem, 10),
  assumptions: strList(6, 240),
  ambiguities: strList(5, 240),
  exclusions: strList(5, 240),
});

export const CriticOut = z.object({
  verdict: z.enum(["ok", "concerns"]).catch("ok"),
  concerns: strList(5, 240),
  contingencyPct: z.coerce
    .number()
    .catch(0)
    .transform((n) => Math.max(0, Math.min(30, Math.round(n)))),
  rejections: lenient(
    z.object({ id: text(10).refine((s) => s.length > 0), reason: text(240).default("") }),
    6,
  ),
});
