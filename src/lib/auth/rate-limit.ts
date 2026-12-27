/**
 * Lab-safe in-memory sliding-window rate limiter.
 *
 * Computer labs share a single NAT IP for hundreds of students starting an exam at once.
 * Therefore:
 *  - Per-account attempts are strictly bounded (5 failures / 15 min in DB + limiter).
 *  - Per-IP ceiling is set to 600 attempts / min so 500+ students behind one NAT IP
 *    can sign in simultaneously without being blocked.
 */

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const recent = bucket.timestamps.filter((t) => t > cutoff);

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });

  // Opportunistic cleanup when map grows large
  if (buckets.size > 5000) {
    for (const [k, v] of buckets.entries()) {
      const alive = v.timestamps.filter((t) => t > cutoff);
      if (alive.length === 0) buckets.delete(k);
      else buckets.set(k, { timestamps: alive });
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Peek whether a key is currently at or over its limit WITHOUT consuming a slot.
 * Used for shared-IP login protection so successful logins never exhaust the bucket.
 */
export function isRateLimited(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  const cutoff = now - windowMs;
  const bucket = buckets.get(key);
  if (!bucket) {
    return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
  }
  const recent = bucket.timestamps.filter((t) => t > cutoff);
  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }
  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitKey(key: string): void {
  buckets.delete(key);
}

/**
 * Shared-IP FAILED-login flood limit (successful logins NEVER consume this counter).
 * 150 failed logins/min stops password-spraying floods without blocking 500 students
 * behind one college lab NAT IP from signing in with valid credentials.
 */
export const LAB_IP_FAILED_LOGIN_LIMIT = 150;
export const LAB_IP_LOGIN_LIMIT = 600;
export const LAB_IP_WINDOW_MS = 60_000;
export const ACCOUNT_RESET_LIMIT = 10;
export const ACCOUNT_RESET_WINDOW_MS = 15 * 60_000;
