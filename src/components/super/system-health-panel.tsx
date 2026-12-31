"use client";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { DetailedSystemHealth } from "@/lib/system-health";
import { cn } from "@/lib/utils";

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
  const heapTotal = Math.max(1, Number(data.runtime.memoryHeapTotalMb) || 1);
  const heapUsed = Number(data.runtime.memoryHeapUsedMb) || 0;
  const heapPct = Math.min(100, Math.round((heapUsed / heapTotal) * 100));
  const overdueCount = data.metrics.overdueAttempts ?? 0;

  const kpis = [
    {
      label: "Active sessions",
      value: data.metrics.activeSessions ?? "—",
      icon: Activity,
      tone: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
    },
    {
      label: "Exams in progress",
      value: data.metrics.inProgressAttempts ?? "—",
      icon: Clock,
      tone: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    },
    {
      label: "Overdue attempts",
      value: data.metrics.overdueAttempts ?? "—",
      icon: AlertTriangle,
      tone:
        overdueCount > 0
          ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
          : "bg-[var(--bg-muted)] text-[var(--text-muted)]",
    },
    {
      label: "Active users",
      value: data.metrics.totalUsers ?? "—",
      icon: Users,
      tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px]",
                healthy
                  ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                  : "bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
              )}
            >
              {healthy ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <XCircle className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">System health</h1>
                <Badge tone={healthy ? "success" : "danger"}>
                  <span className="inline-flex items-center gap-1">
                    {healthy ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {healthy ? "Healthy" : "Degraded"}
                  </span>
                </Badge>
              </div>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Live database connectivity, server runtime, active exam load, and recent error
                diagnostics.
              </p>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Last checked:{" "}
                <span className="font-medium tabular-nums text-[var(--text-secondary)]">
                  {new Date(data.timestamp).toLocaleString("en-ET", {
                    timeZone: "Africa/Nairobi",
                  })}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-primary)]/40">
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
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-3.5 text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} aria-hidden="true" />
              {loading ? "Refreshing…" : "Refresh now"}
            </button>
          </div>
        </div>

        {fetchError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-[10px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3.5 text-sm text-[var(--status-danger)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{fetchError}</span>
          </div>
        ) : null}

        {/* Active Load KPI Cards */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5"
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] ${item.tone}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)]">{item.label}</p>
                  <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {item.value}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Infrastructure Detail Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* PostgreSQL Card */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <Database className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                PostgreSQL database
              </h2>
            </div>
            <Badge tone={data.database.status === "connected" ? "success" : "danger"}>
              {data.database.status === "connected" ? "Connected" : "Disconnected"}
            </Badge>
          </div>

          <dl className="mt-4 divide-y divide-[var(--border-subtle)] text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[var(--text-secondary)]">Status</dt>
              <dd
                className={
                  data.database.status === "connected"
                    ? "font-medium text-[var(--status-success)]"
                    : "font-medium text-[var(--status-danger)]"
                }
              >
                {data.database.status === "connected" ? "Connected" : "Disconnected"}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[var(--text-secondary)]">Latency</dt>
              <dd className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                {data.database.latencyMs} ms
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[var(--text-secondary)]">Configured</dt>
              <dd className="font-medium text-[var(--text-primary)]">
                {data.runtime.dbConfigured ? "Yes" : "No"}
              </dd>
            </div>
          </dl>

          {data.database.errorTitle ? (
            <div className="mt-3 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]">
              <p className="font-semibold">
                {data.database.errorTitle} ({data.database.errorCode})
              </p>
              <p className="mt-0.5">{data.database.errorHint}</p>
            </div>
          ) : null}
        </section>

        {/* Application Runtime Card */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--status-info-bg)] text-[var(--status-info)]">
                <Server className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Application runtime
              </h2>
            </div>
            <Badge tone="neutral">{data.runtime.nodeVersion}</Badge>
          </div>

          <dl className="mt-4 divide-y divide-[var(--border-subtle)] text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[var(--text-secondary)]">Uptime</dt>
              <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                {formatUptime(data.uptimeSeconds)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[var(--text-secondary)]">Memory (RSS)</dt>
              <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                {data.runtime.memoryRssMb} MB
              </dd>
            </div>
            <div className="pt-2.5">
              <div className="flex items-center justify-between text-sm">
                <dt className="text-[var(--text-secondary)]">Heap used</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {data.runtime.memoryHeapUsedMb} / {data.runtime.memoryHeapTotalMb} MB ({heapPct}%)
                </dd>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    heapPct >= 85
                      ? "bg-[var(--status-danger)]"
                      : heapPct >= 70
                        ? "bg-[var(--status-warning)]"
                        : "bg-[var(--brand-primary)]",
                  )}
                  style={{ width: `${heapPct}%` }}
                />
              </div>
            </div>
          </dl>
        </section>
      </div>

      {/* Recent Runtime Errors */}
      <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Recent runtime errors ({data.recentErrors.length})
            </h2>
          </div>
          <Badge tone={data.recentErrors.length === 0 ? "success" : "danger"}>
            {data.recentErrors.length === 0 ? "Clean" : `${data.recentErrors.length} recorded`}
          </Badge>
        </div>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Sanitized in-memory log of the last 50 database and health errors since the server
          started. Credentials are always redacted.
        </p>

        {data.recentErrors.length === 0 ? (
          <div className="mt-4 flex items-center gap-3 rounded-[10px] border border-[var(--status-success)]/25 bg-[var(--status-success-bg)]/45 p-4 text-sm text-[var(--status-success)]">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>No runtime or database errors recorded since startup.</span>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-[10px] border border-[var(--border-subtle)]">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="py-2.5 pl-4 pr-3">Time</th>
                  <th className="py-2.5 pr-3">Source</th>
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.recentErrors.map((err) => (
                  <tr key={err.id} className="hover:bg-[var(--bg-muted)]/35">
                    <td className="whitespace-nowrap py-2.5 pl-4 pr-3 text-xs tabular-nums text-[var(--text-secondary)]">
                      {new Date(err.timestamp).toLocaleString("en-ET", {
                        timeZone: "Africa/Nairobi",
                      })}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-xs text-[var(--text-primary)]">
                      {err.source}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <Badge tone="danger">{err.code}</Badge>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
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
