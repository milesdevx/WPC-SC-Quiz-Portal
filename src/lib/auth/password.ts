import { cpus } from "node:os";
import argon2 from "argon2";
import { z } from "zod";

/**
 * Single source of truth for Argon2id parameters across production and tests.
 * Meets OWASP minimum recommendations (m=19 MiB, t=2, p=1) while keeping
 * 500-student lab login bursts fast and memory-bounded.
 */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const;

// Bound concurrent Argon2id operations so login bursts never starve the Node.js
// event loop for concurrent autosave requests during exams.
const MAX_ARGON2_CONCURRENCY = Math.max(2, Math.min(8, cpus().length));
let activeArgon2 = 0;
const waiters: Array<() => void> = [];

async function withArgon2Slot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeArgon2 >= MAX_ARGON2_CONCURRENCY) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  activeArgon2 += 1;
  try {
    return await fn();
  } finally {
    activeArgon2 -= 1;
    const next = waiters.shift();
    if (next) next();
  }
}

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter")
  .regex(/[a-z]/, "Password must include at least one lowercase letter")
  .regex(/[0-9]/, "Password must include at least one number");

export async function hashPassword(plain: string): Promise<string> {
  return withArgon2Slot(() => argon2.hash(plain, ARGON2_OPTIONS));
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return withArgon2Slot(async () => {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  });
}
