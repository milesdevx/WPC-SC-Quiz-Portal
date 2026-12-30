import { logger } from "@/lib/logger";

export type HealthErrorCode =
  "ECONNREFUSED" | "AUTH_FAILED" | "TIMEOUT" | "DATABASE_NOT_FOUND" | "SCHEMA_MISMATCH" | "UNKNOWN";

export interface ClassifiedDatabaseError {
  code: HealthErrorCode;
  title: string;
  hint: string;
  summary: string;
}

export interface RecordedSystemError {
  id: string;
  timestamp: string;
  source: string;
  code: HealthErrorCode;
  title: string;
  summary: string;
}

const MAX_RECENT_ERRORS = 50;

const globalForHealth = globalThis as unknown as {
  wpcscRecentErrors?: RecordedSystemError[];
  wpcscProcessStartedAt?: number;
};

function getErrorBuffer(): RecordedSystemError[] {
  if (!globalForHealth.wpcscRecentErrors) {
    globalForHealth.wpcscRecentErrors = [];
  }
  return globalForHealth.wpcscRecentErrors;
}

function getProcessStartedAt(): number {
  if (!globalForHealth.wpcscProcessStartedAt) {
    globalForHealth.wpcscProcessStartedAt = Date.now();
  }
  return globalForHealth.wpcscProcessStartedAt;
}

/**
 * Removes potential secrets (URLs with credentials, passwords) from raw error strings
 * before storing in memory or displaying in health diagnostics.
 */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[redacted]")
    .replace(/(password|pass|pwd)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

/**
 * Classifies Prisma, pg, and socket errors into safe, actionable categories.
 */
export function classifyDatabaseError(error: unknown): ClassifiedDatabaseError {
  const prismaCode =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : "";
  const rawMessage = error instanceof Error ? error.message : String(error);
  const msg = rawMessage.toLowerCase();

  if (
    prismaCode === "ECONNREFUSED" ||
    prismaCode === "P1001" ||
    msg.includes("econnrefused") ||
    msg.includes("can't reach database server") ||
    msg.includes("connection refused")
  ) {
    return {
      code: "ECONNREFUSED",
      title: "Database server unreachable",
      hint: "Verify that PostgreSQL is running and listening on the configured host and port.",
      summary: sanitizeErrorMessage(rawMessage),
    };
  }

  if (
    prismaCode === "P1000" ||
    prismaCode === "28P01" ||
    msg.includes("authentication failed") ||
    msg.includes("password authentication failed") ||
    msg.includes("credentials")
  ) {
    return {
      code: "AUTH_FAILED",
      title: "Database authentication failed",
      hint: "Check the database username and password configured in DATABASE_URL.",
      summary: sanitizeErrorMessage(rawMessage),
    };
  }

  if (
    prismaCode === "P1008" ||
    prismaCode === "ETIMEDOUT" ||
    msg.includes("timeout") ||
    msg.includes("timed out")
  ) {
    return {
      code: "TIMEOUT",
      title: "Database connection timed out",
      hint: "The database took too long to respond. Check server load and network latency.",
      summary: sanitizeErrorMessage(rawMessage),
    };
  }

  if (
    prismaCode === "P1003" ||
    prismaCode === "3D000" ||
    (msg.includes("does not exist") && msg.includes("database"))
  ) {
    return {
      code: "DATABASE_NOT_FOUND",
      title: "Database not found",
      hint: "Confirm the database name in DATABASE_URL exists and has been created.",
      summary: sanitizeErrorMessage(rawMessage),
    };
  }

  if (
    prismaCode === "P2021" ||
    prismaCode === "P2022" ||
    prismaCode === "42P01" ||
    (msg.includes("table") && msg.includes("does not exist"))
  ) {
    return {
      code: "SCHEMA_MISMATCH",
      title: "Database schema out of date",
      hint: "Run pending Prisma migrations against the target database.",
      summary: sanitizeErrorMessage(rawMessage),
    };
  }

  return {
    code: "UNKNOWN",
    title: "Database or server error",
    hint: "Review server logs for details and retry the request.",
    summary: sanitizeErrorMessage(rawMessage),
  };
}

export function recordSystemError(source: string, error: unknown): RecordedSystemError {
  const classified = classifyDatabaseError(error);
  const entry: RecordedSystemError = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    source,
    code: classified.code,
    title: classified.title,
    summary: classified.summary,
  };

  const buffer = getErrorBuffer();
  buffer.unshift(entry);
  if (buffer.length > MAX_RECENT_ERRORS) {
    buffer.length = MAX_RECENT_ERRORS;
  }

  logger.error("System health error recorded", {
    source,
    code: classified.code,
    title: classified.title,
    summary: classified.summary,
  });

  return entry;
}

export function getRecentSystemErrors(): RecordedSystemError[] {
  return [...getErrorBuffer()];
}

export function getUptimeSeconds(): number {
  return Math.max(0, Math.floor((Date.now() - getProcessStartedAt()) / 1000));
}

export async function checkDatabaseHealth(): Promise<{
  status: "connected" | "disconnected";
  latencyMs: number;
  error?: ClassifiedDatabaseError;
}> {
  const startedAt = Date.now();
  try {
    const { db } = await import("@/lib/db");
    await db.$queryRaw`SELECT 1`;
    return {
      status: "connected",
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    const classified = classifyDatabaseError(error);
    recordSystemError("health_check", error);
    return {
      status: "disconnected",
      latencyMs: Date.now() - startedAt,
      error: classified,
    };
  }
}

export interface DetailedSystemHealth {
  status: "ok" | "degraded";
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  database: {
    status: "connected" | "disconnected";
    latencyMs: number;
    errorCode?: HealthErrorCode;
    errorTitle?: string;
    errorHint?: string;
  };
  metrics: {
    activeSessions: number | null;
    inProgressAttempts: number | null;
    overdueAttempts: number | null;
    totalUsers: number | null;
  };
  runtime: {
    nodeVersion: string;
    platform: string;
    memoryRssMb: number;
    memoryHeapUsedMb: number;
    memoryHeapTotalMb: number;
    environment: string;
    dbConfigured: boolean;
    trustProxy: boolean;
  };
  recentErrors: RecordedSystemError[];
}

export async function getDetailedSystemHealth(): Promise<DetailedSystemHealth> {
  const dbCheck = await checkDatabaseHealth();
  const mem = process.memoryUsage();
  const now = new Date();

  let activeSessions: number | null = null;
  let inProgressAttempts: number | null = null;
  let overdueAttempts: number | null = null;
  let totalUsers: number | null = null;

  if (dbCheck.status === "connected") {
    try {
      const { db } = await import("@/lib/db");
      const [sessions, inProgress, overdue, users] = await Promise.all([
        db.session.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
        db.attempt.count({ where: { status: "IN_PROGRESS" } }),
        db.attempt.count({ where: { status: "IN_PROGRESS", deadlineAt: { lt: now } } }),
        db.user.count({ where: { archivedAt: null } }),
      ]);
      activeSessions = sessions;
      inProgressAttempts = inProgress;
      overdueAttempts = overdue;
      totalUsers = users;
    } catch (error) {
      recordSystemError("health_metrics", error);
    }
  }

  return {
    status: dbCheck.status === "connected" ? "ok" : "degraded",
    service: "wpc-sc-quiz-portal",
    timestamp: now.toISOString(),
    uptimeSeconds: getUptimeSeconds(),
    database: {
      status: dbCheck.status,
      latencyMs: dbCheck.latencyMs,
      ...(dbCheck.error
        ? {
            errorCode: dbCheck.error.code,
            errorTitle: dbCheck.error.title,
            errorHint: dbCheck.error.hint,
          }
        : {}),
    },
    metrics: {
      activeSessions,
      inProgressAttempts,
      overdueAttempts,
      totalUsers,
    },
    runtime: {
      nodeVersion: process.version,
      platform: process.platform,
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      memoryHeapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      memoryHeapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
      environment: process.env.NODE_ENV ?? "development",
      dbConfigured: Boolean(process.env.DATABASE_URL),
      trustProxy: process.env.TRUST_PROXY === "true" || process.env.TRUST_PROXY === "1",
    },
    recentErrors: getRecentSystemErrors(),
  };
}
