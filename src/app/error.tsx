"use client";

import { AlertTriangle, CheckCircle2, Database, RefreshCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COLLEGE_INFO } from "@/lib/constants";

interface HealthResponse {
  status: "ok" | "degraded";
  timestamp: string;
  uptimeSeconds?: number;
  database: {
    status: "connected" | "disconnected";
    latencyMs?: number;
    errorCode?: string;
    errorTitle?: string;
  };
}

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);

  async function runHealthCheck() {
    setChecking(true);
    setCheckFailed(false);
    try {
      const response = await fetch("/api/v1/health", { cache: "no-store" });
      const data = (await response.json()) as HealthResponse;
      setHealth(data);
    } catch {
      setHealth(null);
      setCheckFailed(true);
    } finally {
      setChecking(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on error mount
  useEffect(() => {
    void runHealthCheck();
  }, []);

  const dbDown = health?.database.status === "disconnected" || checkFailed;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10 text-[var(--text-primary)]">
      <section className="w-full max-w-lg rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-6 w-6 shrink-0 text-[var(--status-warning,#b45309)]"
            aria-hidden="true"
          />
          <div>
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">
              {dbDown ? "System temporarily unavailable" : "Something went wrong"}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {dbDown
                ? `The ${COLLEGE_INFO.appName} cannot reach the database right now. Your saved work is safe. Please try again shortly.`
                : "An unexpected error occurred while loading this page. Try again or return to the sign-in screen."}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              System status
            </span>
            {health?.database.status === "connected" ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Connected ({health.database.latencyMs ?? 0} ms)
              </span>
            ) : checking ? (
              <span className="text-xs text-[var(--text-secondary)]">Checking…</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400">
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {checkFailed
                  ? "Server unreachable"
                  : (health?.database.errorTitle ?? "Database disconnected")}
              </span>
            )}
          </div>

          {health?.database.errorCode ? (
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              Error code:{" "}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px]">
                {health.database.errorCode}
              </code>
            </p>
          ) : null}

          {error.digest ? (
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Reference ID: <code className="font-mono text-[11px]">{error.digest}</code>
            </p>
          ) : null}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:opacity-95"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
          <button
            type="button"
            onClick={() => void runHealthCheck()}
            disabled={checking}
            className="inline-flex h-10 items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-60"
          >
            {checking ? "Checking…" : "Check status"}
          </button>
          <Link
            href="/login"
            className="inline-flex h-10 items-center justify-center rounded-[8px] px-3 text-sm font-medium text-[var(--brand-primary)] hover:underline"
          >
            Go to sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
