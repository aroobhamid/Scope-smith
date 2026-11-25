"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { applyEvent, DEMO_REPO_URL, type Assessment } from "./assessment";
import {
  clearHistory,
  parseHistory,
  readRaw,
  removeAssessment,
  saveAssessment,
  serverSnapshot,
  subscribe,
} from "./history";
import type { StreamEvent } from "./types";

export type StartOpts = { repoUrl: string; brief: string; passcode: string; demo: boolean };

type Action =
  | { type: "start"; a: Assessment }
  | { type: "apply"; e: StreamEvent }
  | { type: "end"; a: Assessment };

function reducer(s: Assessment | null, action: Action): Assessment | null {
  if (action.type === "start") return action.a;
  if (action.type === "end") return action.a;
  return s ? applyEvent(s, action.e) : s;
}

type Ctx = {
  run: Assessment | null;
  history: Assessment[];
  /** The assessment the report pages show: an opened saved one, else the current run, else the latest saved. */
  active: Assessment | null;
  running: boolean;
  start: (o: StartOpts) => Promise<void>;
  cancel: () => void;
  open: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
};

const AssessmentContext = createContext<Ctx | null>(null);

export function AssessmentProvider({ children }: { children: ReactNode }) {
  const [run, dispatch] = useReducer(reducer, null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const raw = useSyncExternalStore(subscribe, readRaw, serverSnapshot);
  const history = useMemo(() => parseHistory(raw), [raw]);

  const start = useCallback(async (o: StartOpts) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    let acc: Assessment = {
      id: crypto.randomUUID(),
      source: o.demo ? "demo" : "live",
      repoUrl: o.demo ? DEMO_REPO_URL : o.repoUrl.trim(),
      brief: o.brief,
      startedAt: Date.now(),
      status: "running",
      events: [],
      results: {},
    };
    setOpenedId(null);
    dispatch({ type: "start", a: acc });

    let doneSeen = false;
    const apply = (e: StreamEvent) => {
      if (e.type === "done") doneSeen = true;
      acc = applyEvent(acc, e);
      dispatch({ type: "apply", e });
    };

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: o.repoUrl, brief: o.brief, passcode: o.passcode, demo: o.demo }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? `Request failed (${res.status}).`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            apply(JSON.parse(line) as StreamEvent);
          } catch {
            /* ignore a malformed line */
          }
        }
      }
      if (!doneSeen && !acc.error) acc = { ...acc, error: "The connection ended before the assessment finished." };
      acc = { ...acc, status: acc.error ? "failed" : "completed" };
    } catch (err) {
      const msg = ac.signal.aborted ? "Assessment cancelled." : err instanceof Error ? err.message : "Something went wrong.";
      acc = { ...acc, status: "failed", error: acc.error ?? msg };
    }
    dispatch({ type: "end", a: acc });
    if (acc.results.repo) saveAssessment(acc);
  }, []);

  const cancel = useCallback(() => abortRef.current?.abort(), []);
  const open = useCallback((id: string) => setOpenedId(id), []);

  const active = useMemo(() => {
    if (openedId) return history.find((h) => h.id === openedId) ?? null;
    return run ?? history[0] ?? null;
  }, [openedId, run, history]);

  const value = useMemo<Ctx>(
    () => ({
      run,
      history,
      active,
      running: run?.status === "running",
      start,
      cancel,
      open,
      remove: removeAssessment,
      clear: clearHistory,
    }),
    [run, history, active, start, cancel, open],
  );

  return <AssessmentContext.Provider value={value}>{children}</AssessmentContext.Provider>;
}

export function useAssessment(): Ctx {
  const c = useContext(AssessmentContext);
  if (!c) throw new Error("useAssessment must be used inside AssessmentProvider");
  return c;
}
