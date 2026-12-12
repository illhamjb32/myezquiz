type RateLimitOptions = {
  limit: number;
  windowMs: number;
};

type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

type Entry = { timestamps: number[] };

/** Sliding-window limiter kept in-process; serverless instances each enforce their own window. */
export function createRateLimiter(options: RateLimitOptions, now: () => number = Date.now) {
  const entries = new Map<string, Entry>();

  function check(key: string): RateLimitResult {
    const current = now();
    const cutoff = current - options.windowMs;
    const entry = entries.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((timestamp) => timestamp > cutoff);
    const allowed = entry.timestamps.length < options.limit;
    if (allowed) entry.timestamps.push(current);
    if (entry.timestamps.length === 0) entries.delete(key);
    else entries.set(key, entry);
    const oldest = entry.timestamps[0];
    return {
      allowed,
      remaining: Math.max(0, options.limit - entry.timestamps.length),
      retryAfterMs: allowed || oldest === undefined ? 0 : Math.max(0, oldest + options.windowMs - current),
    };
  }

  return {
    check,
    reset: () => entries.clear(),
  };
}

export type { RateLimitOptions, RateLimitResult };

/**
 * Limiter berbasis database untuk pembatas yang harus berlaku lintas instance serverless
 * (mis. brute force login). Satu query upsert, jadi aman dari race antar instance.
 * Jendela tetap: hitungan di-reset saat `reset_at` terlewati.
 */
export function createDbRateLimiter(
  sql: (query: TemplateStringsArray, ...params: unknown[]) => Promise<unknown[]>,
  options: RateLimitOptions,
) {
  async function check(key: string, now: number = Date.now()): Promise<RateLimitResult> {
    const nowSec = Math.floor(now / 1000);
    const windowSec = Math.max(1, Math.ceil(options.windowMs / 1000));
    const rows = await sql`
      INSERT INTO rate_limits (key, count, reset_at) VALUES (${key}, 1, ${nowSec + windowSec})
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limits.reset_at <= ${nowSec} THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= ${nowSec} THEN ${nowSec + windowSec} ELSE rate_limits.reset_at END
      RETURNING count, reset_at` as unknown as Array<{ count: number; reset_at: number }>;
    const row = rows[0];
    const count = Number(row?.count ?? 1);
    const resetAt = Number(row?.reset_at ?? nowSec + windowSec);
    const allowed = count <= options.limit;
    return {
      allowed,
      remaining: Math.max(0, options.limit - count),
      retryAfterMs: allowed ? 0 : Math.max(0, resetAt - nowSec) * 1000,
    };
  }

  return { check };
}
