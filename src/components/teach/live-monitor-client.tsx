"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  LockOpen,
  MoreVertical,
  RotateCw,
  Search,
  SquareSlash,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AttemptEventItem {
  id: string;
  eventType: string;
  occurredAt: string;
}

interface MonitorAttempt {
  id: string;
  status: string;
  deadlineAt: string;
  submittedAt: string | null;
  lastActivityAt?: string | null;
  tabSwitchCount?: number;
  events?: AttemptEventItem[];
  student: { id?: string; fullName: string; studentId: string | null };
  _count: { answers: number; events: number };
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  TAB_SWITCH: "Tab switch",
  WINDOW_BLUR: "Window left",
  FULLSCREEN_EXIT: "Fullscreen exited",
  COPY_ATTEMPT: "Copy attempt",
  PASTE_ATTEMPT: "Paste attempt",
  ATTEMPT_STARTED: "Attempt started",
  SESSION_TAKEOVER: "Session recovered",
  TIME_ADDED: "Extra time added",
  ATTEMPT_UNLOCKED: "Session unlocked",
  FORCE_SUBMITTED: "Force submitted",
  AUTO_SUBMITTED: "Auto-submitted",
  MANUAL_SUBMITTED: "Submitted",
};

type MonitorAction = "ADD_TIME" | "UNLOCK" | "FORCE_SUBMIT" | "REMOVE";

function AttemptActionsMenu({
  studentName,
  isActive,
  extraMinutes,
  disabled,
  onAction,
  onGrantAttempts,
}: {
  studentName: string;
  isActive: boolean;
  extraMinutes: number;
  disabled: boolean;
  onAction: (action: MonitorAction, minutes?: number) => void;
  onGrantAttempts: (tries: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 200;
      const estHeight = 250;
      const openUp = window.innerHeight - rect.bottom < estHeight && rect.top > estHeight;
      setPos({
        top: openUp ? Math.max(8, rect.top - 4) : rect.bottom + 4,
        left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
        openUp,
      });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      const t = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(t) &&
        btnRef.current &&
        !btnRef.current.contains(t)
      ) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onScroll() {
      setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  function run(action: MonitorAction, minutes?: number) {
    setOpen(false);
    onAction(action, minutes);
  }

  return (
    <div className="inline-block text-left">
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for ${studentName}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          style={{
            position: "fixed",
            top: pos.top,
            left: pos.left,
            transform: pos.openUp ? "translateY(-100%)" : undefined,
          }}
          className="z-50 w-48 overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 shadow-xl"
        >
          {isActive ? (
            <>
              {[5, 10, 15].map((m) => (
                <button
                  key={m}
                  type="button"
                  role="menuitem"
                  onClick={() => run("ADD_TIME", m)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                >
                  <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Add +{m} minutes</span>
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                onClick={() => run("ADD_TIME", extraMinutes)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <Clock className="h-3.5 w-3.5 text-[var(--brand-primary)]" aria-hidden="true" />
                <span>Add +{extraMinutes}m (custom)</span>
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => run("UNLOCK")}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <LockOpen className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Unlock session</span>
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
            </>
          ) : null}
          {[1, 2].map((tries) => (
            <button
              key={tries}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onGrantAttempts(tries);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--brand-primary)] hover:bg-[var(--bg-muted)]"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Grant +{tries} attempt{tries === 1 ? "" : "s"}
              </span>
            </button>
          ))}
          {isActive ? (
            <>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => run("FORCE_SUBMIT")}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <SquareSlash className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Force submit</span>
              </button>
            </>
          ) : null}
          <div className="my-1 border-t border-[var(--border-subtle)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run("REMOVE")}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Remove attempt</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function LiveMonitorClient({
  quizId,
  courseLabel,
  quizTitle,
  suspiciousMonitoringEnabled = true,
  initialAttempts,
}: {
  quizId: string;
  courseLabel?: string;
  quizTitle?: string;
  suspiciousMonitoringEnabled?: boolean;
  initialAttempts: MonitorAttempt[];
}) {
  const [attempts, setAttempts] = useState<MonitorAttempt[]>(initialAttempts);
  const [inspectedAttemptId, setInspectedAttemptId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [extraMinutes, setExtraMinutes] = useState("10");
  const [searchQuery, setSearchQuery] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState("ALL");
  const [eventDateFilter, setEventDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "IN_PROGRESS" | "SUBMITTED">("ALL");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(`/api/v1/quizzes/${quizId}/monitor/stream`);
    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as { attempts?: MonitorAttempt[] };
        if (data.attempts) setAttempts(data.attempts);
      } catch {
        // ignore malformed chunk
      }
    };
    return () => es.close();
  }, [quizId]);

  const parsedExtra = Math.min(120, Math.max(1, Number(extraMinutes || "10")));

  const filteredAttempts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attempts.filter((a) => {
      if (statusFilter === "IN_PROGRESS" && a.status !== "IN_PROGRESS") return false;
      if (statusFilter === "SUBMITTED" && a.status === "IN_PROGRESS") return false;
      if (eventTypeFilter !== "ALL") {
        const events = a.events ?? [];
        const hasType = events.some((ev) => ev.eventType === eventTypeFilter);
        if (!hasType) return false;
      }
      if (eventDateFilter) {
        const events = a.events ?? [];
        const matchesDate = events.some((ev) => ev.occurredAt.slice(0, 10) === eventDateFilter);
        if (!matchesDate) return false;
      }
      if (!q) return true;
      return (
        a.student.fullName.toLowerCase().includes(q) ||
        (a.student.studentId ?? "").toLowerCase().includes(q)
      );
    });
  }, [attempts, searchQuery, statusFilter, eventTypeFilter, eventDateFilter]);

  const inProgressAttempts = useMemo(
    () => attempts.filter((a) => a.status === "IN_PROGRESS"),
    [attempts],
  );
  const selectableVisible = filteredAttempts;
  const allVisibleSelected =
    selectableVisible.length > 0 && selectableVisible.every((a) => selectedIds.has(a.id));

  const submittedCount = attempts.length - inProgressAttempts.length;

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const a of selectableVisible) next.delete(a.id);
      } else {
        for (const a of selectableVisible) next.add(a.id);
      }
      return next;
    });
  }

  async function executeForTargets(targetIds: string[], action: MonitorAction, minutes?: number) {
    setError(null);
    setMessage(null);
    if (targetIds.length === 0) return;

    if (reason.trim().length < 3) {
      setError("Enter a reason (min 3 characters) before running a monitor action.");
      return;
    }

    if (action === "FORCE_SUBMIT") {
      const label =
        targetIds.length === 1 ? "this student's attempt" : `${targetIds.length} selected attempts`;
      if (!window.confirm(`Force submit ${label}? This cannot be undone.`)) return;
    }

    if (action === "REMOVE") {
      const label =
        targetIds.length === 1 ? "this student's attempt" : `${targetIds.length} selected attempts`;
      if (
        !window.confirm(
          `Remove ${label}? This permanently deletes the attempt, saved answers, and any associated result.`,
        )
      ) {
        return;
      }
    }

    setBusy(true);
    let successCount = 0;
    const removedIds: string[] = [];
    let lastErr: string | null = null;
    try {
      for (const attemptId of targetIds) {
        const res = await fetch(`/api/v1/quizzes/${quizId}/monitor/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attemptId, action, minutes, reason: reason.trim() }),
        });
        if (res.ok) {
          successCount += 1;
          if (action === "REMOVE") removedIds.push(attemptId);
        } else {
          const data = await res.json().catch(() => ({}));
          lastErr = data?.error?.message ?? "Action failed.";
        }
      }
      if (removedIds.length > 0) {
        const removedSet = new Set(removedIds);
        setAttempts((prev) => prev.filter((a) => !removedSet.has(a.id)));
      }
      if (successCount > 0) {
        const actionText =
          action === "ADD_TIME"
            ? `Added +${minutes ?? 0}m`
            : action === "UNLOCK"
              ? "Unlocked session"
              : action === "REMOVE"
                ? "Removed attempt"
                : "Force submitted";
        setMessage(`${actionText} for ${successCount} student(s).`);
        setSelectedIds(new Set());
        setReason("");
      }
      if (lastErr && successCount === 0) {
        setError(lastErr);
      } else if (lastErr) {
        setError(`Some actions failed: ${lastErr}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function grantAttemptsForStudentIdentifiers(identifiers: string[], addExtraTries: number) {
    setError(null);
    setMessage(null);
    if (reason.trim().length < 3) {
      setError("Enter a reason (min 3 characters) before granting extra attempts.");
      return;
    }
    setBusy(true);
    try {
      let success = 0;
      let lastErr: string | null = null;
      for (const studentIdentifier of identifiers) {
        const res = await fetch(`/api/v1/quizzes/${quizId}/accommodations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentIdentifier,
            extraTries: addExtraTries,
            extraMinutes: 0,
            reason: reason.trim(),
          }),
        });
        if (res.ok) success += 1;
        else {
          const data = await res.json().catch(() => ({}));
          lastErr = data?.error?.message ?? "Could not grant extra attempts.";
        }
      }
      if (success > 0) {
        setMessage(`Granted +${addExtraTries} extra attempt(s) to ${success} student(s).`);
        setSelectedIds(new Set());
        setReason("");
      }
      if (lastErr && success === 0) setError(lastErr);
    } finally {
      setBusy(false);
    }
  }

  async function grantAttemptsToAllAssigned(addExtraTries: number) {
    setError(null);
    setMessage(null);
    if (reason.trim().length < 3) {
      setError("Enter a reason (min 3 characters) before granting bulk extra attempts.");
      return;
    }
    if (
      !window.confirm(
        `Grant +${addExtraTries} additional attempt(s) to ALL students assigned to this quiz?`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/accommodations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applyToAllAssigned: true,
          addExtraTries,
          reason: reason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not grant bulk extra attempts.");
        return;
      }
      setMessage(
        `Granted +${addExtraTries} extra attempt(s) to ${data.updatedCount ?? 0} assigned student(s).`,
      );
      setReason("");
    } finally {
      setBusy(false);
    }
  }

  const selectedAttempts = attempts.filter((a) => selectedIds.has(a.id));
  const activeSelectedIds = selectedAttempts
    .filter((a) => a.status === "IN_PROGRESS")
    .map((a) => a.id);
  const selectedStudentIdentifiers = Array.from(
    new Set(
      selectedAttempts.map((a) => a.student.studentId?.trim() ?? "").filter((id) => id.length > 0),
    ),
  );

  return (
    <div className="space-y-5">
      {/* Live Summary Stats */}
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Total attempts</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {attempts.length}
            </dd>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">In progress</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--brand-primary)]">
              {inProgressAttempts.length}
            </dd>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Submitted</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {submittedCount}
            </dd>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
      </dl>

      {/* Status Filter Pills + Live Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <fieldset className="flex flex-wrap gap-1.5 border-0 p-0" aria-label="Filter by status">
          {(
            [
              { id: "ALL", label: "All", count: attempts.length },
              { id: "IN_PROGRESS", label: "In progress", count: inProgressAttempts.length },
              { id: "SUBMITTED", label: "Submitted", count: submittedCount },
            ] as const
          ).map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                }`}
              >
                <span>{pill.label}</span>
                <span className="tabular-nums opacity-80">{pill.count}</span>
              </button>
            );
          })}
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void grantAttemptsToAllAssigned(1)}
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>+1 attempt (all)</span>
          </Button>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              suspiciousMonitoringEnabled
                ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
            }`}
          >
            Monitoring: {suspiciousMonitoringEnabled ? "ON" : "OFF"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Live updates
          </span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="space-y-1.5 lg:col-span-2">
          <label
            htmlFor="monitor-reason"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            Recorded reason (required for actions)
          </label>
          <Input
            id="monitor-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Lab power outage, 10 minutes added"
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="monitor-minutes"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            Custom extra min
          </label>
          <Input
            id="monitor-minutes"
            type="number"
            min={1}
            max={120}
            value={extraMinutes}
            onChange={(e) => setExtraMinutes(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="monitor-search"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            Search student
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              id="monitor-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name or ID"
              className="pl-9"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="monitor-event-type"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            Event type
          </label>
          <select
            id="monitor-event-type"
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-sm"
          >
            <option value="ALL">All events</option>
            <option value="TAB_SWITCH">Tab switch</option>
            <option value="WINDOW_BLUR">Window left</option>
            <option value="FULLSCREEN_EXIT">Fullscreen exited</option>
            <option value="COPY_ATTEMPT">Copy attempt</option>
            <option value="PASTE_ATTEMPT">Paste attempt</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="monitor-event-date"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            Activity date
          </label>
          <Input
            id="monitor-event-date"
            type="date"
            value={eventDateFilter}
            onChange={(e) => setEventDateFilter(e.target.value)}
          />
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedAttempts.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--brand-primary)]/40 bg-[var(--brand-primary-soft)] px-4 py-2.5">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-[var(--brand-primary)]">
              {selectedAttempts.length} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-[var(--text-secondary)] hover:underline"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {activeSelectedIds.length > 0 ? (
              <>
                {[5, 10, 15].map((m) => (
                  <Button
                    key={m}
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void executeForTargets(activeSelectedIds, "ADD_TIME", m)}
                  >
                    +{m}m
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void executeForTargets(activeSelectedIds, "ADD_TIME", parsedExtra)}
                >
                  +{parsedExtra}m custom
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void executeForTargets(activeSelectedIds, "UNLOCK")}
                >
                  Unlock
                </Button>
              </>
            ) : null}
            {[1, 2].map((tries) => (
              <Button
                key={tries}
                size="sm"
                variant="secondary"
                disabled={busy || selectedStudentIdentifiers.length === 0}
                onClick={() =>
                  void grantAttemptsForStudentIdentifiers(selectedStudentIdentifiers, tries)
                }
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />+{tries} attempt
                {tries === 1 ? "" : "s"}
              </Button>
            ))}
            {activeSelectedIds.length > 0 ? (
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => void executeForTargets(activeSelectedIds, "FORCE_SUBMIT")}
              >
                Force submit
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() =>
                void executeForTargets(
                  selectedAttempts.map((a) => a.id),
                  "REMOVE",
                )
              }
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove</span>
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-3.5 py-2.5 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}

      {/* Table */}
      <div className="overflow-x-auto rounded-[8px] border border-[var(--border-subtle)]">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="w-10 py-2.5 pl-4 pr-2">
                <input
                  type="checkbox"
                  aria-label="Select all visible students"
                  checked={allVisibleSelected}
                  disabled={selectableVisible.length === 0}
                  onChange={toggleAllVisible}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
              </th>
              <th className="py-2.5 pr-3">Student</th>
              <th className="py-2.5 pr-3">Status</th>
              <th className="py-2.5 pr-3">Deadline</th>
              <th className="py-2.5 pr-3">Answered</th>
              <th className="py-2.5 pr-3">Tab switches</th>
              <th className="py-2.5 pr-3">Last activity</th>
              <th className="py-2.5 pr-3">Events</th>
              <th className="py-2.5 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {filteredAttempts.map((a) => {
              const isActive = a.status === "IN_PROGRESS";
              return (
                <tr key={a.id} className="transition-colors hover:bg-[var(--bg-muted)]/50">
                  <td className="py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${a.student.fullName}`}
                      checked={selectedIds.has(a.id)}
                      onChange={() => toggleOne(a.id)}
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-[11px] font-semibold text-[var(--brand-primary)]">
                        {a.student.fullName.trim().slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--text-primary)]">
                          {a.student.fullName}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          {a.student.studentId ?? "—"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <Badge
                      tone={
                        isActive ? "info" : a.status === "FORCE_SUBMITTED" ? "warning" : "success"
                      }
                    >
                      {a.status === "IN_PROGRESS"
                        ? "In progress"
                        : a.status === "FORCE_SUBMITTED"
                          ? "Force submitted"
                          : a.status === "AUTO_SUBMITTED"
                            ? "Auto submitted"
                            : "Submitted"}
                    </Badge>
                  </td>
                  <td className="py-3 pr-3 text-xs tabular-nums text-[var(--text-secondary)]">
                    {new Date(a.deadlineAt).toLocaleTimeString("en-ET", {
                      timeZone: "Africa/Nairobi",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="py-3 pr-3 tabular-nums">{a._count.answers}</td>
                  <td className="py-3 pr-3">
                    <button
                      type="button"
                      onClick={() => setInspectedAttemptId(a.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums transition-colors hover:opacity-85 ${
                        (a.tabSwitchCount ?? 0) > 0
                          ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] ring-1 ring-[var(--status-warning)]/30"
                          : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {(a.tabSwitchCount ?? 0) > 0 ? (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      <span>{a.tabSwitchCount ?? 0}</span>
                    </button>
                  </td>
                  <td className="py-3 pr-3 text-xs tabular-nums text-[var(--text-secondary)]">
                    {a.lastActivityAt
                      ? new Date(a.lastActivityAt).toLocaleTimeString("en-ET", {
                          timeZone: "Africa/Nairobi",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })
                      : "—"}
                  </td>
                  <td className="py-3 pr-3 tabular-nums">
                    <button
                      type="button"
                      onClick={() => setInspectedAttemptId(a.id)}
                      className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
                    >
                      {a._count.events}
                    </button>
                  </td>
                  <td className="py-3 pr-4 text-right">
                    <AttemptActionsMenu
                      studentName={a.student.fullName}
                      isActive={isActive}
                      extraMinutes={parsedExtra}
                      disabled={busy}
                      onAction={(action, mins) => void executeForTargets([a.id], action, mins)}
                      onGrantAttempts={(tries) => {
                        const identifier = a.student.studentId ?? "";
                        if (!identifier) {
                          setError("Student has no student ID on record.");
                          return;
                        }
                        void grantAttemptsForStudentIdentifiers([identifier], tries);
                      }}
                    />
                  </td>
                </tr>
              );
            })}
            {filteredAttempts.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-sm text-[var(--text-muted)]">
                  {attempts.length === 0
                    ? "No students have started this quiz yet."
                    : "No students match your search."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Recorded Tab-Switch & Activity Events Modal */}
      {(() => {
        const inspected = inspectedAttemptId
          ? (attempts.find((a) => a.id === inspectedAttemptId) ?? null)
          : null;
        if (!inspected) return null;
        const events = inspected.events ?? [];
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="attempt-events-title"
          >
            <button
              type="button"
              aria-label="Close activity log"
              onClick={() => setInspectedAttemptId(null)}
              className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
            />
            <div className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
                <div>
                  <h2
                    id="attempt-events-title"
                    className="text-base font-semibold text-[var(--text-primary)]"
                  >
                    Activity log — {inspected.student.fullName}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {inspected.student.studentId ?? "No ID"}
                    {courseLabel ? ` · ${courseLabel}` : ""}
                    {quizTitle ? ` · ${quizTitle}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedAttemptId(null)}
                  aria-label="Close"
                  className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-4 overflow-y-auto px-5 py-4">
                <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-2.5">
                    <dt className="text-[var(--text-muted)]">Tab switches</dt>
                    <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--status-warning)]">
                      {inspected.tabSwitchCount ?? 0}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-2.5">
                    <dt className="text-[var(--text-muted)]">Total events</dt>
                    <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {inspected._count.events}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-2.5">
                    <dt className="text-[var(--text-muted)]">Status</dt>
                    <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                      {inspected.status.replaceAll("_", " ")}
                    </dd>
                  </div>
                </dl>

                <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                  Tab-switch and focus events indicate browser window changes only and are not
                  automatic proof of misconduct.
                </p>

                {events.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[var(--text-muted)]">
                    No activity events recorded for this attempt.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)] rounded-[8px] border border-[var(--border-subtle)]">
                    {events.map((ev) => {
                      const isSwitch =
                        ev.eventType === "TAB_SWITCH" || ev.eventType === "WINDOW_BLUR";
                      return (
                        <li
                          key={ev.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isSwitch
                                  ? "bg-[var(--status-warning)]"
                                  : "bg-[var(--brand-primary)]"
                              }`}
                              aria-hidden="true"
                            />
                            {EVENT_TYPE_LABELS[ev.eventType] ?? ev.eventType}
                          </span>
                          <time className="tabular-nums text-[var(--text-muted)]">
                            {new Date(ev.occurredAt).toLocaleString("en-ET", {
                              timeZone: "Africa/Nairobi",
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </time>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex justify-end border-t border-[var(--border-subtle)] px-5 py-3">
                <Button variant="secondary" size="sm" onClick={() => setInspectedAttemptId(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
