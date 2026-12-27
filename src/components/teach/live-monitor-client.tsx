"use client";

import { AlertCircle, CheckCircle2, Clock, LockOpen, SquareSlash } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface MonitorAttempt {
  id: string;
  status: string;
  deadlineAt: string;
  submittedAt: string | null;
  student: { fullName: string; studentId: string | null };
  _count: { answers: number; events: number };
}

export function LiveMonitorClient({
  quizId,
  initialAttempts,
}: {
  quizId: string;
  initialAttempts: MonitorAttempt[];
}) {
  const [attempts, setAttempts] = useState<MonitorAttempt[]>(initialAttempts);
  const [reason, setReason] = useState("");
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

  async function runAction(
    attemptId: string,
    action: "ADD_TIME" | "UNLOCK" | "FORCE_SUBMIT",
    minutes?: number,
  ) {
    setError(null);
    setMessage(null);
    if (reason.trim().length < 3) {
      setError("Enter a reason (min 3 characters) before running a monitor action.");
      return;
    }
    const res = await fetch(`/api/v1/quizzes/${quizId}/monitor/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attemptId, action, minutes, reason: reason.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Action failed.");
      return;
    }
    setMessage(`Action ${action} recorded.`);
    setReason("");
  }

  return (
    <div className="space-y-4">
      <div className="max-w-md space-y-1.5">
        <label
          htmlFor="monitor-reason"
          className="block text-xs font-medium text-[var(--text-primary)]"
        >
          Recorded reason for monitor actions
        </label>
        <Input
          id="monitor-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Lab power outage, 10 minutes added"
        />
      </div>

      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--status-danger)]">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-[var(--status-success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {message}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="py-2 pr-4">Student</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4">Answered</th>
              <th className="py-2 pr-4">Events</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {attempts.map((a) => (
              <tr key={a.id}>
                <td className="py-2.5 pr-4">
                  <p className="font-medium">{a.student.fullName}</p>
                  <p className="text-xs text-[var(--text-muted)]">{a.student.studentId ?? "—"}</p>
                </td>
                <td className="py-2.5 pr-4">
                  <Badge tone={a.status === "IN_PROGRESS" ? "info" : "success"}>{a.status}</Badge>
                </td>
                <td className="py-2.5 pr-4 tabular-nums">{a._count.answers}</td>
                <td className="py-2.5 pr-4 tabular-nums">{a._count.events}</td>
                <td className="py-2.5 text-right">
                  {a.status === "IN_PROGRESS" ? (
                    <div className="inline-flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void runAction(a.id, "ADD_TIME", 10)}
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>+10m</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void runAction(a.id, "UNLOCK")}
                      >
                        <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Unlock</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void runAction(a.id, "FORCE_SUBMIT")}
                      >
                        <SquareSlash className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Force submit</span>
                      </Button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
            {attempts.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-sm text-[var(--text-muted)]">
                  No students have started this quiz yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
