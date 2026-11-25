export const fmt = (n: number) => n.toLocaleString("en-US");
export const usd = (n: number) => `$${fmt(n)}`;
export const dateStr = (ts: number) =>
  new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const rel = (ms: number) => `+${(ms / 1000).toFixed(1)}s`;
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
