"use client";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  Users,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { DetailedSystemHealth } from "@/lib/system-health";

function formatUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function SystemHealthPanel({ initialData }: { initialData: DetailedSystemHealth }) {
  const [data, setData] = useState<DetailedSystemHealth>(initialData);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const response = await fetch("/api/v1/super/health", { cache: "no-store" });
      if (!response.ok && response.status !== 503) {
        throw new Error(`Status check failed (${response.status})`);
      }
      const next = (await response.json()) as DetailedSystemHealth;
      setData(next);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Unable to reach health endpoint.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, refresh]);

  const healthy = data.status === "ok" && data.database.status === "connected";

  return (
    <div className="space-y-6">
      <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">System health</h1>
              {healthy ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Healthy
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950/60 dark:text-red-300">
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Degraded
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Live database connectivity, server runtime, active exam load, and recent error
              diagnostics.
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Last checked:{" "}
              {new Date(data.timestamp).toLocaleString("en-ET", {
                timeZone: "Africa/Nairobi",
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
              />
              Auto-refresh (15s)
            </label>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-3.5 text-sm font-medium text-white hover:opacity-95 disabled:opacity-60"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {loading ? "Refreshing…" : "Refresh now"}
            </button>
          </div>
        </div>

        {fetchError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-[8px] border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fetchError}</span>
          </div>
        ) : null}

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {/* Database Card */}
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Database className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
              <span>PostgreSQL database</span>
            </div>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Status</dt>
                <dd
                  className={
                    data.database.status === "connected"
                      ? "font-medium text-emerald-700 dark:text-emerald-400"
                      : "font-medium text-red-700 dark:text-red-400"
                  }
                >
                  {data.database.status === "connected" ? "Connected" : "Disconnected"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Latency</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.database.latencyMs} ms
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Configured</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {data.runtime.dbConfigured ? "Yes" : "No"}
                </dd>
              </div>
            </dl>
            {data.database.errorTitle ? (
              <div className="mt-3 rounded-[6px] border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                <p className="font-semibold">
                  {data.database.errorTitle} ({data.database.errorCode})
                </p>
                <p className="mt-0.5">{data.database.errorHint}</p>
              </div>
            ) : null}
          </div>

          {/* Runtime Card */}
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Server className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
              <span>Application runtime</span>
            </div>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Uptime</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {formatUptime(data.uptimeSeconds)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Node.js</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.runtime.nodeVersion}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Memory (RSS)</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.runtime.memoryRssMb} MB
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Heap used</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.runtime.memoryHeapUsedMb} / {data.runtime.memoryHeapTotalMb} MB
                </dd>
              </div>
            </dl>
          </div>

          {/* Exam Load Card */}
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Users className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
              <span>Active load</span>
            </div>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Active sessions</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.metrics.activeSessions ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Exams in progress</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.metrics.inProgressAttempts ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Overdue attempts</dt>
                <dd
                  className={
                    (data.metrics.overdueAttempts ?? 0) > 0
                      ? "font-medium tabular-nums text-amber-700 dark:text-amber-400"
                      : "font-medium tabular-nums text-[var(--text-primary)]"
                  }
                >
                  {data.metrics.overdueAttempts ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Active users</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.metrics.totalUsers ?? "—"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Recent Errors Buffer */}
      <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Recent runtime errors ({data.recentErrors.length})
            </h2>
          </div>
        </div>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Sanitized in-memory log of the last 50 database and health errors since the server
          started. Credentials are always redacted.
        </p>

        {data.recentErrors.length === 0 ? (
          <p className="mt-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 text-sm text-[var(--text-secondary)]">
            No runtime or database errors recorded since startup.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.recentErrors.map((err) => (
                  <tr key={err.id}>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-xs tabular-nums text-[var(--text-secondary)]">
                      {new Date(err.timestamp).toLocaleString("en-ET", {
                        timeZone: "Africa/Nairobi",
                      })}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-xs text-[var(--text-primary)]">
                      {err.source}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span className="inline-flex rounded bg-red-100 px-2 py-0.5 font-mono text-xs font-medium text-red-800 dark:bg-red-950/60 dark:text-red-300">
                        {err.code}
                      </span>
                    </td>
                    <td className="py-2.5 text-xs text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">{err.title}:</span>{" "}
                      {err.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
