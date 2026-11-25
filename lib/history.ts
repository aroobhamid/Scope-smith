import type { Assessment } from "./assessment";

/**
 * Assessment history lives in this browser's localStorage only. It is exposed as an external
 * store so React can read it without hydration mismatches (server snapshot is always empty).
 */
const KEY = "scopesmith.history.v1";
const MAX = 10;
const MAX_EVENTS = 600;
const listeners = new Set<() => void>();

export const serverSnapshot = () => "[]";

export function readRaw(): string {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function parseHistory(raw: string): Assessment[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? (v as Assessment[]) : [];
  } catch {
    return [];
  }
}

function write(list: Assessment[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    try {
      // Storage full: keep the summaries, drop the bulky traces, and retry once.
      localStorage.setItem(KEY, JSON.stringify(list.map((a) => ({ ...a, events: [] }))));
    } catch {
      /* storage unavailable: history simply isn't saved */
    }
  }
  listeners.forEach((l) => l());
}

export function saveAssessment(a: Assessment) {
  const trimmed = { ...a, events: a.events.slice(-MAX_EVENTS) };
  write([trimmed, ...parseHistory(readRaw()).filter((x) => x.id !== a.id)].slice(0, MAX));
}

export function removeAssessment(id: string) {
  write(parseHistory(readRaw()).filter((x) => x.id !== id));
}

export function clearHistory() {
  write([]);
}
