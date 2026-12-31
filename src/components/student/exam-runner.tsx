"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  LayoutGrid,
  Loader2,
  WifiOff,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MathText } from "@/components/math/math-text";
import { Button } from "@/components/ui/button";
import { COLLEGE_INFO } from "@/lib/constants";
import type { StudentQuestionPayload } from "@/lib/exam-engine";
import {
  clearAllOfflineExamData,
  getPendingAnswersForAttempt,
  queuePendingAnswer,
  removePendingAnswer,
} from "@/lib/exam-offline-queue";
import { cn } from "@/lib/utils";

const ACTIVE_EXAM_LOCK_MESSAGE =
  "Your exam is in progress. You cannot leave this page until you submit your exam.";

interface AnswerState {
  answerJson: unknown;
  isFlagged: boolean;
  revision: number;
}

export function ExamRunner({
  attemptId,
  courseLabel,
  quizTitle,
  studentName,
  studentIdLabel,
  serverNowIso,
  deadlineAtIso,
  initialStatus,
  questions,
  initialAnswers,
  recoveredAfterOutage = false,
}: {
  attemptId: string;
  courseLabel: string;
  quizTitle: string;
  studentName: string;
  studentIdLabel: string;
  serverNowIso: string;
  deadlineAtIso: string;
  initialStatus: string;
  questions: StudentQuestionPayload[];
  initialAnswers: Array<{
    questionId: string;
    answerJson: unknown;
    isFlagged: boolean;
    revision: number;
  }>;
  recoveredAfterOutage?: boolean;
}) {
  const router = useRouter();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"saved" | "saving" | "offline" | "reconnecting">(
    "saved",
  );
  const [showRecoveryBanner, setShowRecoveryBanner] = useState(recoveredAfterOutage);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(initialStatus !== "IN_PROGRESS");
  const [submitting, setSubmitting] = useState(false);

  // Anchor remaining time to monotonic server offset so changing the computer clock has ZERO effect.
  const initialRemainingMs = Math.max(
    0,
    new Date(deadlineAtIso).getTime() - new Date(serverNowIso).getTime(),
  );
  const mountPerfRef = useRef<number>(typeof performance !== "undefined" ? performance.now() : 0);
  const [remainingSeconds, setRemainingSeconds] = useState(Math.ceil(initialRemainingMs / 1000));

  const [answers, setAnswers] = useState<Record<string, AnswerState>>(() => {
    const map: Record<string, AnswerState> = {};
    for (const a of initialAnswers) {
      map[a.questionId] = {
        answerJson: a.answerJson,
        isFlagged: a.isFlagged,
        revision: a.revision,
      };
    }
    return map;
  });

  const textDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmittedRef = useRef(false);

  const sendEvent = useCallback(
    (
      eventType:
        | "TAB_SWITCH"
        | "WINDOW_BLUR"
        | "FULLSCREEN_EXIT"
        | "COPY_ATTEMPT"
        | "PASTE_ATTEMPT",
    ) => {
      if (submitted) return;
      void fetch(`/api/v1/attempts/${attemptId}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType }),
      }).catch(() => {});
    },
    [attemptId, submitted],
  );

  const persistAnswer = useCallback(
    async (questionId: string, state: AnswerState) => {
      setSyncStatus("saving");
      try {
        const res = await fetch(`/api/v1/attempts/${attemptId}/answers/${questionId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(state),
        });
        if (!res.ok) {
          throw new Error("Save rejected");
        }
        await removePendingAnswer(attemptId, questionId);
        setSyncStatus("saved");
      } catch {
        await queuePendingAnswer({
          attemptId,
          questionId,
          answerJson: state.answerJson,
          isFlagged: state.isFlagged,
          revision: state.revision,
          updatedAt: Date.now(),
        });
        setSyncStatus("offline");
      }
    },
    [attemptId],
  );

  // Flush IndexedDB offline queue on reconnect
  useEffect(() => {
    async function flushQueue() {
      const pending = await getPendingAnswersForAttempt(attemptId);
      if (pending.length === 0) {
        setSyncStatus("saved");
        return;
      }
      setSyncStatus("reconnecting");
      for (const entry of pending) {
        await persistAnswer(entry.questionId, {
          answerJson: entry.answerJson,
          isFlagged: entry.isFlagged,
          revision: entry.revision,
        });
      }
    }
    const onOffline = () => setSyncStatus("offline");
    void flushQueue();
    window.addEventListener("online", flushQueue);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", flushQueue);
      window.removeEventListener("offline", onOffline);
    };
  }, [attemptId, persistAnswer]);

  // Keep server-side exam session lease alive with a 25s heartbeat while active.
  useEffect(() => {
    if (submitted) return;
    let cancelled = false;

    async function sendHeartbeat() {
      try {
        const res = await fetch(`/api/v1/attempts/${attemptId}/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (cancelled) return;
        if (res.status === 409) {
          setWarningMessage(
            "Your examination is currently active in another session. Multiple simultaneous examination connections are not allowed.",
          );
          return;
        }
        if (!res.ok) {
          setSyncStatus("offline");
          return;
        }
        const data = (await res.json()) as { ok?: boolean; status?: string };
        if (data.status && data.status !== "IN_PROGRESS") {
          setSubmitted(true);
          return;
        }
        setSyncStatus((prev) => (prev === "offline" || prev === "reconnecting" ? "saved" : prev));
      } catch {
        if (!cancelled) setSyncStatus("offline");
      }
    }

    const interval = setInterval(() => {
      void sendHeartbeat();
    }, 25_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [attemptId, submitted]);

  // Monotonic server-synced countdown timer
  useEffect(() => {
    if (submitted) return;
    mountPerfRef.current = performance.now();
    const timer = setInterval(() => {
      const elapsedMs = performance.now() - mountPerfRef.current;
      const secs = Math.max(0, Math.ceil((initialRemainingMs - elapsedMs) / 1000));
      setRemainingSeconds(secs);
    }, 1000);
    return () => clearInterval(timer);
  }, [initialRemainingMs, submitted]);

  // Prevent leaving an active exam via Back button, internal links, or closing the tab
  useEffect(() => {
    if (submitted) return;

    const currentUrl = window.location.href;
    const examPath = `/student/attempts/${attemptId}`;
    window.history.pushState({ examGuard: true, attemptId }, "", currentUrl);

    const onPopState = () => {
      window.history.pushState({ examGuard: true, attemptId }, "", currentUrl);
      setWarningMessage(ACTIVE_EXAM_LOCK_MESSAGE);
      sendEvent("WINDOW_BLUR");
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ACTIVE_EXAM_LOCK_MESSAGE;
      return ACTIVE_EXAM_LOCK_MESSAGE;
    };

    const onDocumentClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      try {
        const resolved = new URL(anchor.href, window.location.origin);
        if (resolved.pathname !== examPath) {
          event.preventDefault();
          event.stopPropagation();
          setWarningMessage(ACTIVE_EXAM_LOCK_MESSAGE);
          sendEvent("WINDOW_BLUR");
        }
      } catch {
        event.preventDefault();
        event.stopPropagation();
        setWarningMessage(ACTIVE_EXAM_LOCK_MESSAGE);
      }
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onDocumentClick, true);

    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onDocumentClick, true);
    };
  }, [attemptId, sendEvent, submitted]);

  // Log tab switches, blur, copy, and paste as instructor signals (no harsh accusations)
  useEffect(() => {
    if (submitted) return;
    const onVisibility = () => {
      if (document.hidden) {
        setWarningMessage("Tab switch recorded. Please keep the exam window open.");
        sendEvent("TAB_SWITCH");
      }
    };
    const onCopy = () => {
      setWarningMessage("Copy attempt recorded.");
      sendEvent("COPY_ATTEMPT");
    };
    const onPaste = () => {
      setWarningMessage("Paste attempt recorded.");
      sendEvent("PASTE_ATTEMPT");
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, [sendEvent, submitted]);

  function updateAnswer(questionId: string, nextValue: unknown, debounce = false) {
    const prev = answers[questionId] ?? { answerJson: null, isFlagged: false, revision: 0 };
    const nextState: AnswerState = {
      answerJson: nextValue,
      isFlagged: prev.isFlagged,
      revision: prev.revision + 1,
    };
    setAnswers((map) => ({ ...map, [questionId]: nextState }));

    if (debounce) {
      if (textDebounceRef.current) clearTimeout(textDebounceRef.current);
      textDebounceRef.current = setTimeout(() => {
        void persistAnswer(questionId, nextState);
      }, 450);
    } else {
      void persistAnswer(questionId, nextState);
    }
  }

  function toggleFlag(questionId: string) {
    const prev = answers[questionId] ?? { answerJson: null, isFlagged: false, revision: 0 };
    const nextState: AnswerState = {
      ...prev,
      isFlagged: !prev.isFlagged,
      revision: prev.revision + 1,
    };
    setAnswers((map) => ({ ...map, [questionId]: nextState }));
    void persistAnswer(questionId, nextState);
  }

  function hasAnswer(questionId: string): boolean {
    const val = answers[questionId]?.answerJson;
    if (val === null || val === undefined || val === "") return false;
    if (Array.isArray(val)) return val.length > 0;
    return true;
  }

  const handleSubmitExam = useCallback(async () => {
    setSubmitting(true);
    try {
      if (textDebounceRef.current) {
        clearTimeout(textDebounceRef.current);
        textDebounceRef.current = null;
      }
      const res = await fetch(`/api/v1/attempts/${attemptId}/submit`, { method: "POST" });
      if (res.ok) {
        await clearAllOfflineExamData();
        setSubmitted(true);
        setShowConfirmSubmit(false);
        router.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, router]);

  // Automatically submit as soon as the server-synced timer reaches 00:00
  useEffect(() => {
    if (submitted || remainingSeconds > 0 || autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    setWarningMessage("Time is up. Submitting your exam automatically...");
    void handleSubmitExam();
  }, [handleSubmitExam, remainingSeconds, submitted]);

  const mm = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
  const ss = String(remainingSeconds % 60).padStart(2, "0");
  const timerWarn =
    remainingSeconds <= 60 ? "danger" : remainingSeconds <= 300 ? "warning" : "normal";

  const currentQuestion = questions[currentIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.questionId] : undefined;
  const unansweredCount = questions.filter((q) => !hasAnswer(q.questionId)).length;

  if (submitted) {
    const answeredTotal = questions.filter((q) => hasAnswer(q.questionId)).length;
    const isAuto = initialStatus === "AUTO_SUBMITTED" || remainingSeconds === 0;
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-12">
        <div className="w-full max-w-lg overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm">
          <div className="border-b border-[var(--border-subtle)] bg-[var(--status-success-bg)] px-6 py-7 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--status-success)]/30 bg-[var(--bg-surface)] text-[var(--status-success)]">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[var(--status-success)]">
              {isAuto ? "Time expired · Auto-submitted" : "Submitted successfully"}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Attempt submitted
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Your answers for <strong>{quizTitle}</strong> have been securely saved on the server.
            </p>
          </div>

          <div className="space-y-5 px-6 py-5">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Course
                </dt>
                <dd className="mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {courseLabel}
                </dd>
              </div>
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Questions answered
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {answeredTotal} / {questions.length}
                </dd>
              </div>
            </dl>

            <p className="text-center text-xs text-[var(--text-muted)]">
              Scores will appear on your <strong>Results</strong> page once your instructor releases
              them.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button onClick={() => router.push("/student/quizzes")}>Back to my quizzes</Button>
              <Button variant="secondary" onClick={() => router.push("/student/results")}>
                View my results
              </Button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const navGrid = (
    <div className="grid grid-cols-5 gap-2">
      {questions.map((q, idx) => {
        const answered = hasAnswer(q.questionId);
        const flagged = answers[q.questionId]?.isFlagged ?? false;
        const current = !showSummary && idx === currentIndex;
        return (
          <button
            key={q.questionId}
            type="button"
            onClick={() => {
              setCurrentIndex(idx);
              setShowSummary(false);
              setMobileNavOpen(false);
            }}
            className={cn(
              "relative flex h-10 items-center justify-center rounded-[6px] border text-sm font-medium tabular-nums",
              answered
                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]",
              current && "ring-2 ring-[var(--brand-primary)] ring-offset-2",
            )}
            aria-label={`Question ${idx + 1}${answered ? ", answered" : ""}${flagged ? ", flagged" : ""}`}
          >
            {idx + 1}
            {flagged ? (
              <span
                className="absolute top-0 right-0 h-0 w-0 border-t-[10px] border-l-[10px] border-t-[var(--status-danger)] border-l-transparent"
                aria-hidden="true"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-page)]">
      {/* Focused Exam Top Bar — no drawers, search, or notifications */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src={COLLEGE_INFO.logoPath}
              alt={`${COLLEGE_INFO.fullName} logo`}
              width={130}
              height={32}
              className="hidden h-8 w-auto object-contain sm:block"
            />
            <div className="min-w-0">
              <p className="truncate text-xs text-[var(--text-muted)]">{courseLabel}</p>
              <h1 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {quizTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-right text-xs md:block">
              <span className="block font-medium text-[var(--text-primary)]">{studentName}</span>
              <span className="block text-[var(--text-muted)]">{studentIdLabel}</span>
            </span>

            <span
              role="status"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                syncStatus === "saved" &&
                  "border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]",
                (syncStatus === "saving" || syncStatus === "reconnecting") &&
                  "border-[var(--brand-primary)]/30 bg-[var(--status-info-bg)] text-[var(--status-info)]",
                syncStatus === "offline" &&
                  "border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
              )}
            >
              {syncStatus === "saving" || syncStatus === "reconnecting" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : syncStatus === "offline" ? (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {syncStatus === "saving"
                  ? "Saving"
                  : syncStatus === "reconnecting"
                    ? "Reconnecting"
                    : syncStatus === "offline"
                      ? "Connection Lost"
                      : "Saved"}
              </span>
            </span>

            <div
              aria-live="polite"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-sm font-semibold tabular-nums",
                timerWarn === "normal" &&
                  "border-[var(--border-strong)] bg-[var(--bg-muted)] text-[var(--text-primary)]",
                timerWarn === "warning" &&
                  "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
                timerWarn === "danger" &&
                  "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
              )}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                {mm}:{ss}
              </span>
              {timerWarn === "warning" ? <span className="text-xs">(&lt;5m)</span> : null}
              {timerWarn === "danger" ? <span className="text-xs">(&lt;1m)</span> : null}
            </div>
          </div>
        </div>
      </header>

      {showRecoveryBanner ? (
        <div className="mx-auto mt-3 flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex flex-1 items-center justify-between gap-3 rounded-[8px] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] px-4 py-2 text-xs text-[var(--status-success)]">
            <span>
              Examination resumed. Your previously saved answers and original remaining time have
              been restored.
            </span>
            <button
              type="button"
              onClick={() => setShowRecoveryBanner(false)}
              aria-label="Dismiss recovery notice"
              className="rounded p-0.5 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {warningMessage ? (
        <div
          role="alert"
          className="border-b border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-4 py-2 text-center text-xs text-[var(--status-warning)]"
        >
          <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          {warningMessage}
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-6 sm:px-6">
        <main className="min-w-0 flex-1">
          {showSummary ? (
            <section className="space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <h2 className="text-lg font-semibold">Summary of attempt</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Unanswered questions: <strong>{unansweredCount}</strong> of {questions.length}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Question</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {questions.map((q, idx) => (
                      <tr key={q.questionId}>
                        <td className="py-2 pr-4 tabular-nums">Question {idx + 1}</td>
                        <td className="py-2 pr-4">
                          {hasAnswer(q.questionId) ? "Answer saved" : "Not yet answered"}
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentIndex(idx);
                              setShowSummary(false);
                            }}
                            className="text-sm font-medium text-[var(--brand-primary)] hover:underline"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Button size="lg" onClick={() => setShowConfirmSubmit(true)}>
                Submit all and finish
              </Button>
            </section>
          ) : currentQuestion ? (
            <div className="grid gap-4 md:grid-cols-[180px_1fr]">
              {/* Left Moodle Question Info Box */}
              <div className="h-fit space-y-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Question {currentIndex + 1}
                </p>
                <p className="text-[var(--text-secondary)]">
                  {hasAnswer(currentQuestion.questionId) ? "Answer saved" : "Not yet answered"}
                </p>
                <p className="text-[var(--text-secondary)]">
                  Marked out of {currentQuestion.marks}
                </p>
                <button
                  type="button"
                  onClick={() => toggleFlag(currentQuestion.questionId)}
                  className={cn(
                    "inline-flex items-center gap-1.5 font-medium",
                    currentAnswer?.isFlagged
                      ? "text-[var(--status-danger)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{currentAnswer?.isFlagged ? "Remove flag" : "Flag question"}</span>
                </button>
              </div>

              {/* Tinted Question Card */}
              <div className="space-y-5">
                <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--brand-primary-soft)] p-5 sm:p-6">
                  <div className="text-base text-[var(--text-primary)]">
                    <MathText text={currentQuestion.stem} />
                  </div>

                  {currentQuestion.mediaId ? (
                    <div className="mt-4">
                      {/* biome-ignore lint/performance/noImgElement: authenticated API media route */}
                      <img
                        src={`/api/v1/media/${currentQuestion.mediaId}`}
                        alt="Question attachment"
                        className="max-h-80 rounded-[8px] border border-[var(--border-subtle)] object-contain"
                      />
                    </div>
                  ) : null}

                  <div className="mt-5 space-y-2.5">
                    {currentQuestion.type === "SINGLE_CHOICE" ||
                    currentQuestion.type === "TRUE_FALSE" ? (
                      currentQuestion.options.map((opt) => {
                        const checked = currentAnswer?.answerJson === opt.optionKey;
                        return (
                          <label
                            key={opt.optionKey}
                            className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-[8px] border bg-[var(--bg-surface)] p-3.5 text-sm",
                              checked
                                ? "border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]"
                                : "border-[var(--border-strong)] hover:bg-[var(--bg-muted)]",
                            )}
                          >
                            <input
                              type="radio"
                              name={`q-${currentQuestion.questionId}`}
                              checked={checked}
                              onChange={() =>
                                updateAnswer(currentQuestion.questionId, opt.optionKey)
                              }
                              className="mt-0.5"
                            />
                            <span className="font-mono text-xs font-semibold">
                              {opt.optionKey}.
                            </span>
                            <MathText text={opt.text} />
                          </label>
                        );
                      })
                    ) : currentQuestion.type === "MULTIPLE_CHOICE" ? (
                      currentQuestion.options.map((opt) => {
                        const selected = Array.isArray(currentAnswer?.answerJson)
                          ? (currentAnswer.answerJson as string[])
                          : [];
                        const checked = selected.includes(opt.optionKey);
                        return (
                          <label
                            key={opt.optionKey}
                            className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-[8px] border bg-[var(--bg-surface)] p-3.5 text-sm",
                              checked
                                ? "border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]"
                                : "border-[var(--border-strong)] hover:bg-[var(--bg-muted)]",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = checked
                                  ? selected.filter((k) => k !== opt.optionKey)
                                  : [...selected, opt.optionKey];
                                updateAnswer(currentQuestion.questionId, next);
                              }}
                              className="mt-0.5"
                            />
                            <span className="font-mono text-xs font-semibold">
                              {opt.optionKey}.
                            </span>
                            <MathText text={opt.text} />
                          </label>
                        );
                      })
                    ) : currentQuestion.type === "MATCHING" ? (
                      <div className="space-y-3">
                        {currentQuestion.options.map((opt) => {
                          const pairs =
                            currentAnswer?.answerJson &&
                            typeof currentAnswer.answerJson === "object" &&
                            !Array.isArray(currentAnswer.answerJson)
                              ? (currentAnswer.answerJson as Record<string, string>)
                              : {};
                          return (
                            <div
                              key={opt.optionKey}
                              className="flex flex-col gap-2 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="flex items-start gap-2 text-sm">
                                <span className="font-mono text-xs font-semibold">
                                  {opt.optionKey}.
                                </span>
                                <MathText text={opt.text} />
                              </div>
                              <select
                                aria-label={`Match for ${opt.optionKey}`}
                                value={pairs[opt.optionKey] ?? ""}
                                onChange={(e) => {
                                  updateAnswer(currentQuestion.questionId, {
                                    ...pairs,
                                    [opt.optionKey]: e.target.value,
                                  });
                                }}
                                className="h-9 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-sm sm:min-w-[180px]"
                              >
                                <option value="">Choose match...</option>
                                {(currentQuestion.matchChoices ?? []).map((choice) => (
                                  <option key={choice} value={choice}>
                                    {choice}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    ) : currentQuestion.type === "ORDERING" ? (
                      (() => {
                        const defaultOrder = currentQuestion.options.map((o) => o.optionKey);
                        const order =
                          Array.isArray(currentAnswer?.answerJson) &&
                          currentAnswer.answerJson.length === defaultOrder.length
                            ? (currentAnswer.answerJson as string[])
                            : defaultOrder;
                        const optMap = new Map(
                          currentQuestion.options.map((o) => [o.optionKey, o]),
                        );
                        const move = (idx: number, dir: -1 | 1) => {
                          const target = idx + dir;
                          if (target < 0 || target >= order.length) return;
                          const next = [...order];
                          const tmp = next[idx] as string;
                          next[idx] = next[target] as string;
                          next[target] = tmp;
                          updateAnswer(currentQuestion.questionId, next);
                        };
                        return (
                          <div className="space-y-2">
                            {order.map((key, idx) => {
                              const opt = optMap.get(key);
                              return (
                                <div
                                  key={key}
                                  className="flex items-center justify-between gap-3 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs text-[var(--text-muted)]">
                                      {idx + 1}.
                                    </span>
                                    <MathText text={opt?.text ?? key} />
                                  </div>
                                  <div className="flex gap-1">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => move(idx, -1)}
                                      className="rounded border border-[var(--border-strong)] px-2 py-1 text-xs disabled:opacity-40"
                                      aria-label={`Move item ${idx + 1} up`}
                                    >
                                      Up
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === order.length - 1}
                                      onClick={() => move(idx, 1)}
                                      className="rounded border border-[var(--border-strong)] px-2 py-1 text-xs disabled:opacity-40"
                                      aria-label={`Move item ${idx + 1} down`}
                                    >
                                      Down
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()
                    ) : currentQuestion.type === "NUMERIC" ? (
                      <input
                        type="number"
                        step="any"
                        value={
                          typeof currentAnswer?.answerJson === "string" ||
                          typeof currentAnswer?.answerJson === "number"
                            ? String(currentAnswer.answerJson)
                            : ""
                        }
                        onChange={(e) =>
                          updateAnswer(currentQuestion.questionId, e.target.value, true)
                        }
                        placeholder="Enter a number"
                        className="h-10 w-full max-w-xs rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                      />
                    ) : currentQuestion.type === "FILL_IN_BLANK" ? (
                      <input
                        type="text"
                        value={
                          typeof currentAnswer?.answerJson === "string"
                            ? currentAnswer.answerJson
                            : ""
                        }
                        onChange={(e) =>
                          updateAnswer(currentQuestion.questionId, e.target.value, true)
                        }
                        placeholder="Type the missing word or phrase"
                        className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                      />
                    ) : (
                      <textarea
                        rows={currentQuestion.type === "ESSAY" ? 6 : 2}
                        value={
                          typeof currentAnswer?.answerJson === "string"
                            ? currentAnswer.answerJson
                            : ""
                        }
                        onChange={(e) =>
                          updateAnswer(currentQuestion.questionId, e.target.value, true)
                        }
                        placeholder="Type your answer here..."
                        className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm"
                      />
                    )}
                  </div>

                  {hasAnswer(currentQuestion.questionId) ? (
                    <button
                      type="button"
                      onClick={() => updateAnswer(currentQuestion.questionId, null)}
                      className="mt-4 text-xs font-medium text-[var(--brand-primary)] hover:underline"
                    >
                      Clear my choice
                    </button>
                  ) : null}
                </section>

                <div className="flex items-center justify-between gap-3">
                  <Button
                    variant="secondary"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  >
                    Previous page
                  </Button>
                  {currentIndex < questions.length - 1 ? (
                    <Button onClick={() => setCurrentIndex((i) => i + 1)}>Next page</Button>
                  ) : (
                    <Button onClick={() => setShowSummary(true)}>Finish attempt...</Button>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </main>

        {/* Right Quiz Navigation Block (Desktop) */}
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-20 space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h2 className="text-sm font-semibold">Quiz navigation</h2>
            {navGrid}
            <Button variant="secondary" className="w-full" onClick={() => setShowSummary(true)}>
              Finish attempt...
            </Button>
          </div>
        </aside>
      </div>

      {/* Mobile Navigation Drawer Trigger */}
      <div className="sticky bottom-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:hidden">
        <Button variant="secondary" className="w-full" onClick={() => setMobileNavOpen(true)}>
          <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          <span>Quiz navigation ({questions.length})</span>
        </Button>
      </div>

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden">
          <div className="w-full space-y-4 rounded-t-[12px] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Quiz navigation</h2>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navGrid}
            <Button
              className="w-full"
              onClick={() => {
                setShowSummary(true);
                setMobileNavOpen(false);
              }}
            >
              Finish attempt...
            </Button>
          </div>
        </div>
      ) : null}

      {/* Centered Focus-Mode Submit Confirmation Modal */}
      {showConfirmSubmit ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
        >
          <button
            type="button"
            aria-label="Return to attempt"
            disabled={submitting}
            onClick={() => setShowConfirmSubmit(false)}
            className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--status-warning-bg)] px-6 py-5 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--status-warning)]/30 bg-[var(--bg-surface)] text-[var(--status-warning)]">
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2
                id="confirm-submit-title"
                className="mt-3 text-lg font-semibold text-[var(--text-primary)]"
              >
                Submit your exam now?
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Once submitted, you cannot change your answers for this attempt.
              </p>
            </div>

            <div className="space-y-4 px-6 py-5">
              <dl className="grid grid-cols-2 gap-3 text-center text-sm">
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Answered
                  </dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--status-success)]">
                    {questions.length - unansweredCount}
                  </dd>
                </div>
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Unanswered
                  </dt>
                  <dd
                    className={`mt-0.5 text-lg font-bold tabular-nums ${
                      unansweredCount > 0
                        ? "text-[var(--status-warning)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {unansweredCount}
                  </dd>
                </div>
              </dl>

              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => setShowConfirmSubmit(false)}
                >
                  Return to attempt
                </Button>
                <Button type="button" disabled={submitting} onClick={() => void handleSubmitExam()}>
                  {submitting ? "Submitting..." : "Confirm submit"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
