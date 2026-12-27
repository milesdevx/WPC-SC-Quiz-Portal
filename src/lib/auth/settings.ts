import { db } from "@/lib/db";

export const SELF_REGISTRATION_KEY = "registration.self_enabled";
export const MAX_FAILED_ATTEMPTS_KEY = "security.login_max_failed_attempts";
export const LOCKOUT_MINUTES_KEY = "security.login_lockout_minutes";

export async function isSelfRegistrationEnabled(): Promise<boolean> {
  const row = await db.setting.findUnique({
    where: { key: SELF_REGISTRATION_KEY },
    select: { valueJson: true },
  });
  return row?.valueJson === true;
}

export async function getLoginLockoutConfig(): Promise<{
  maxFailedAttempts: number;
  lockoutMinutes: number;
}> {
  const rows = await db.setting.findMany({
    where: { key: { in: [MAX_FAILED_ATTEMPTS_KEY, LOCKOUT_MINUTES_KEY] } },
    select: { key: true, valueJson: true },
  });
  const map = new Map(rows.map((r) => [r.key, r.valueJson]));
  const rawMax = map.get(MAX_FAILED_ATTEMPTS_KEY);
  const rawMins = map.get(LOCKOUT_MINUTES_KEY);
  return {
    maxFailedAttempts: typeof rawMax === "number" && rawMax >= 3 ? rawMax : 5,
    lockoutMinutes: typeof rawMins === "number" && rawMins >= 1 ? rawMins : 15,
  };
}
