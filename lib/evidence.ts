const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Finds a verbatim quote inside file content (whitespace-insensitive) and returns its
 * 1-based line number. This is how model claims are tied to real source text.
 */
export function locateQuote(content: string, quote: string): { line: number; snippet: string } | null {
  const q = quote.trim();
  if (q.length < 10 || q.length > 240) return null;
  const pattern = q.split(/\s+/).map(escapeRe).join("\\s+");
  const m = new RegExp(pattern).exec(content);
  if (!m) return null;
  return { line: content.slice(0, m.index).split("\n").length, snippet: m[0].slice(0, 240) };
}
