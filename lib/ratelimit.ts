const hits = new Map<string, number[]>();

/**
 * Best-effort sliding-window limiter. Serverless instances do not share memory, so this
 * is a speed bump against casual abuse, not a hard guarantee. The key's spend cap is the hard limit.
 */
export function allow(
  key: string,
  limit = 6,
  windowMs = 3_600_000,
  now = Date.now(),
): { ok: boolean; retryAfterSec: number } {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterSec: Math.ceil((recent[0] + windowMs - now) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  }
  return { ok: true, retryAfterSec: 0 };
}

export function resetRateLimit() {
  hits.clear();
}
