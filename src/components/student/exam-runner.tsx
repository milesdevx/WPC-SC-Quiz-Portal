"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  LayoutGrid,
  ListChecks,
  Loader2,
  WifiOff,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "@/components/math/math-text";
import { WptcAiCompanion } from "@/components/student/wptc-ai-companion";
import { Button } from "@/components/ui/button";
import { COLLEGE_INFO } from "@/lib/constants";
import type { StudentQuestionPayload } from "@/lib/exam-engine";
import {
  clearAllOfflineExamData,
  getPendingAnswersForAttempt,
  queuePendingAnswer,
  removePendingAnswer,
} from "@/lib/exam-offline-queue";
import { WPTC_AI_MESSAGES, type WptcAiMood } from "@/lib/i18n/exam-messages";
import type { Locale } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";

const ACTIVE_EXAM_LOCK_MESSAGE =
  "Your exam is in progress. You cannot leave this page until you submit your exam.";

const QUESTION_TYPE_LABELS: Record<string, { label: string; hint?: string }> = {
  SINGLE_CHOICE: { label: "Single choice", hint: "Select one answer." },
  MULTIPLE_CHOICE: { label: "Multiple select", hint: "Select all that apply." },
  TRUE_FALSE: { label: "True / False", hint: "Select True or False." },
  MATCHING: { label: "Matching", hint: "Choose the best match for each item." },
  ORDERING: { label: "Ordering", hint: "Arrange the items in the correct order." },
  FILL_IN_BLANK: { label: "Fill in the blank", hint: "Enter the missing word or phrase." },
  NUMERIC: { label: "Numeric answer", hint: "Enter a numeric value." },
  SHORT_ANSWER: { label: "Short answer", hint: "Write a brief response." },
  ESSAY: { label: "Essay", hint: "Write a detailed response." },
};

interface AnswerState {
  answerJson: unknown;
  isFlagged: boolean;
  revision: number;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ExamRunner({
  attemptId,
  courseLabel,
  quizTitle,
  quizInstructions,
  studentName,
  studentIdLabel,
  serverNowIso,
  deadlineAtIso,
  initialStatus,
  questions,
  initialAnswers,
  recoveredAfterOutage = false,
  initialTabSwitchCount = 0,
  initialLocale = "en",
  questionsPerPage = 1,
  assistantName,
}: {
  attemptId: string;
  courseLabel: string;
  quizTitle: string;
  quizInstructions?: string | null;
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
  initialTabSwitchCount?: number;
  initialLocale?: Locale;
  questionsPerPage?: number;
  assistantName?: string;
}) {
  const safePageSize = Math.min(10, Math.max(1, Math.floor(questionsPerPage || 1)));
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
  const [tabSwitchCount, setTabSwitchCount] = useState(initialTabSwitchCount);
  const [locale] = useState<Locale>(initialLocale);
  const [assistantTransientMood, setAssistantTransientMood] = useState<WptcAiMood | null>(
    "greeting",
  );
  const [isInteracting, setIsInteracting] = useState(false);
  const [isIdleSleeping, setIsIdleSleeping] = useState(false);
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

  const pendingDebouncedMapRef = useRef<
    Map<string, { timer: ReturnType<typeof setTimeout>; state: AnswerState }>
  >(new Map());
  const autoSubmittedRef = useRef(false);
  const lastSwitchRecordedAtRef = useRef(0);
  const wasAwayRef = useRef(false);
  const wasOfflineRef = useRef(false);
  const assistantResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interactingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashAssistantMood = useCallback((mood: WptcAiMood, durationMs = 7000) => {
    setAssistantTransientMood(mood);
    if (assistantResetTimerRef.current) clearTimeout(assistantResetTimerRef.current);
    if (durationMs > 0) {
      assistantResetTimerRef.current = setTimeout(() => {
        setAssistantTransientMood(null);
      }, durationMs);
    }
  }, []);

  const markInteracting = useCallback(() => {
    setIsInteracting(true);
    setIsIdleSleeping(false);
    if (interactingTimerRef.current) clearTimeout(interactingTimerRef.current);
    interactingTimerRef.current = setTimeout(() => setIsInteracting(false), 8_000);
  }, []);

  // Enter gentle sleeping state after 45s without student input/navigation
  useEffect(() => {
    if (submitted) return;
    const resetIdle = () => {
      setIsIdleSleeping(false);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => setIsIdleSleeping(true), 45_000);
    };
    resetIdle();
    const onScroll = () => {
      resetIdle();
      markInteracting();
    };
    window.addEventListener("pointerdown", resetIdle, { passive: true });
    window.addEventListener("keydown", resetIdle, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", resetIdle);
      window.removeEventListener("keydown", resetIdle);
      window.removeEventListener("scroll", onScroll);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (interactingTimerRef.current) clearTimeout(interactingTimerRef.current);
    };
  }, [markInteracting, submitted]);

  // Show WPTC AI greeting briefly when starting, then switch to main reminder
  useEffect(() => {
    if (submitted) return;
    const t = setTimeout(() => {
      setAssistantTransientMood((curr) => (curr === "greeting" ? "reminder" : curr));
    }, 6_000);
    const t2 = setTimeout(() => {
      setAssistantTransientMood((curr) => (curr === "reminder" ? null : curr));
    }, 15_000);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
      if (assistantResetTimerRef.current) clearTimeout(assistantResetTimerRef.current);
    };
  }, [submitted]);

  const sendEvent = useCallback(
    (
      eventType:
        | "TAB_SWITCH"
        | "WINDOW_BLUR"
        | "FULLSCREEN_EXIT"
        | "COPY_ATTEMPT"
        | "PASTE_ATTEMPT",
      metadata?: Record<string, unknown>,
    ) => {
      if (submitted) return;
      void fetch(`/api/v1/attempts/${attemptId}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, ...(metadata ? { metadata } : {}) }),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { tabSwitchCount?: number };
          if (typeof data.tabSwitchCount === "number") {
            setTabSwitchCount(data.tabSwitchCount);
          }
        })
        .catch(() => {});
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
        const cameBackOnline = wasOfflineRef.current;
        wasOfflineRef.current = false;
        setSyncStatus("saved");
        flashAssistantMood(cameBackOnline ? "reconnected" : "answer_saved", 3_500);
      } catch {
        await queuePendingAnswer({
          attemptId,
          questionId,
          answerJson: state.answerJson,
          isFlagged: state.isFlagged,
          revision: state.revision,
          updatedAt: Date.now(),
        });
        wasOfflineRef.current = true;
        setSyncStatus("offline");
      }
    },
    [attemptId, flashAssistantMood],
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
            "Your examination is currently active in another browser or device. Multiple simultaneous connections to the same examination are not allowed.",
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

  // Close drawer / confirmation dialog on Escape
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showConfirmSubmit && !submitting) {
        setShowConfirmSubmit(false);
      } else if (mobileNavOpen) {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen, showConfirmSubmit, submitting]);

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

  // Log tab switches, window leave/return, copy, and paste as instructor signals (never auto-submits)
  useEffect(() => {
    if (submitted) return;
    const assistantCopy = WPTC_AI_MESSAGES[locale];

    const recordLeave = (trigger: "visibilitychange" | "blur") => {
      const now = Date.now();
      wasAwayRef.current = true;
      flashAssistantMood("tab_switch", 12_000);
      setWarningMessage(`${assistantCopy.warningTitle} ${assistantCopy.warningBody}`);
      if (now - lastSwitchRecordedAtRef.current < 3_000) return;
      lastSwitchRecordedAtRef.current = now;
      sendEvent(trigger === "blur" ? "WINDOW_BLUR" : "TAB_SWITCH", { trigger });
    };

    const recordReturn = () => {
      if (!wasAwayRef.current) return;
      wasAwayRef.current = false;
      flashAssistantMood("welcome_back", 6_000);
    };

    const onVisibility = () => {
      if (document.hidden) {
        recordLeave("visibilitychange");
      } else {
        recordReturn();
      }
    };
    const onBlur = () => {
      if (!document.hidden) {
        recordLeave("blur");
      }
    };
    const onFocus = () => {
      recordReturn();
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
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, [flashAssistantMood, locale, sendEvent, submitted]);

  function updateAnswer(questionId: string, nextValue: unknown, debounce = false) {
    const prev = answers[questionId] ?? { answerJson: null, isFlagged: false, revision: 0 };
    const nextState: AnswerState = {
      answerJson: nextValue,
      isFlagged: prev.isFlagged,
      revision: prev.revision + 1,
    };
    setAnswers((map) => ({ ...map, [questionId]: nextState }));
    markInteracting();
    if (nextValue !== null && nextValue !== "" && assistantTransientMood === null) {
      flashAssistantMood("answering", 3_500);
    }

    if (debounce) {
      const existing = pendingDebouncedMapRef.current.get(questionId);
      if (existing) clearTimeout(existing.timer);
      const timer = setTimeout(() => {
        pendingDebouncedMapRef.current.delete(questionId);
        void persistAnswer(questionId, nextState);
      }, 450);
      pendingDebouncedMapRef.current.set(questionId, { timer, state: nextState });
    } else {
      const existing = pendingDebouncedMapRef.current.get(questionId);
      if (existing) {
        clearTimeout(existing.timer);
        pendingDebouncedMapRef.current.delete(questionId);
      }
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

  const hasAnswer = useCallback(
    (questionId: string): boolean => {
      const val = answers[questionId]?.answerJson;
      if (val === null || val === undefined || val === "") return false;
      if (Array.isArray(val)) return val.length > 0;
      if (typeof val === "object") {
        return Object.values(val as Record<string, unknown>).some(
          (v) => v !== null && v !== undefined && v !== "",
        );
      }
      return true;
    },
    [answers],
  );

  const handleSubmitExam = useCallback(async () => {
    setSubmitting(true);
    try {
      const pendingEntries = Array.from(pendingDebouncedMapRef.current.entries());
      pendingDebouncedMapRef.current.clear();
      for (const [questionId, entry] of pendingEntries) {
        clearTimeout(entry.timer);
        await persistAnswer(questionId, entry.state);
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
  }, [attemptId, persistAnswer, router]);

  // Automatically submit as soon as the server-synced timer reaches 00:00
  useEffect(() => {
    if (submitted || remainingSeconds > 0 || autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    setWarningMessage("Deadline reached. Submitting your examination automatically...");
    void handleSubmitExam();
  }, [handleSubmitExam, remainingSeconds, submitted]);

  const counts = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of questions) {
      if (hasAnswer(q.questionId)) answered += 1;
      if (answers[q.questionId]?.isFlagged) flagged += 1;
    }
    return {
      total: questions.length,
      answered,
      unanswered: questions.length - answered,
      flagged,
    };
  }, [answers, hasAnswer, questions]);

  const timerState =
    remainingSeconds === 0
      ? "expired"
      : remainingSeconds <= 60
        ? "danger"
        : remainingSeconds <= 300
          ? "warning"
          : "normal";

  const totalPages = Math.max(1, Math.ceil(questions.length / safePageSize));
  const currentPage = Math.min(totalPages - 1, Math.floor(currentIndex / safePageSize));
  const pageStart = currentPage * safePageSize;
  const pageEnd = Math.min(questions.length, pageStart + safePageSize);
  const pageQuestions = questions.slice(pageStart, pageEnd);
  const pageAnsweredCount = pageQuestions.filter((q) => hasAnswer(q.questionId)).length;
  const pageTotalMarks = pageQuestions.reduce((sum, q) => sum + Number(q.marks), 0);

  const currentQuestion = questions[currentIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.questionId] : undefined;
  const currentAnswered = currentQuestion ? hasAnswer(currentQuestion.questionId) : false;
  const currentFlagged = currentAnswer?.isFlagged ?? false;

  function goToQuestion(idx: number) {
    setCurrentIndex(idx);
    setShowSummary(false);
    setMobileNavOpen(false);
    if (safePageSize > 1 && typeof document !== "undefined") {
      setTimeout(() => {
        const el = document.getElementById(`exam-q-${idx}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  }

  function goToPage(pageIdx: number) {
    const clamped = Math.min(totalPages - 1, Math.max(0, pageIdx));
    setCurrentIndex(clamped * safePageSize);
    setShowSummary(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function openFinishDialog() {
    setMobileNavOpen(false);
    setShowConfirmSubmit(true);
  }

  const effectiveAssistantMood: WptcAiMood =
    submitted || submitting
      ? "submitted"
      : showConfirmSubmit
        ? counts.unanswered > 0
          ? "finish_unanswered"
          : "finish_review"
        : syncStatus === "offline"
          ? "offline"
          : assistantTransientMood === "tab_switch" ||
              assistantTransientMood === "welcome_back" ||
              assistantTransientMood === "reconnected" ||
              assistantTransientMood === "finish_return"
            ? assistantTransientMood
            : syncStatus === "saving" || syncStatus === "reconnecting"
              ? "saving"
              : remainingSeconds <= 300
                ? "low_time"
                : isIdleSleeping && assistantTransientMood === null
                  ? "sleeping"
                  : (assistantTransientMood ?? "focused");

  if (submitted) {
    const isAuto = initialStatus === "AUTO_SUBMITTED" || remainingSeconds === 0;
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-12">
        <div className="w-full max-w-lg overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm">
          <div className="border-b border-[var(--border-subtle)] bg-[var(--status-success-bg)] px-6 py-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--status-success)]/30 bg-[var(--bg-surface)] text-[var(--status-success)] shadow-xs">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[var(--status-success)]">
              {isAuto ? "Time expired · Auto-submitted" : "Submitted successfully"}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Attempt Submitted
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Your answers for <strong>{quizTitle}</strong> have been securely saved on the server.
            </p>
          </div>

          <div className="space-y-5 px-6 py-6">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Course
                </dt>
                <dd className="mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {courseLabel}
                </dd>
              </div>
              <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-4 py-3">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Questions answered
                </dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {counts.answered} / {counts.total}
                </dd>
              </div>
            </dl>

            <p className="text-center text-xs text-[var(--text-muted)]">
              Scores will appear on your <strong>Results</strong> page once your instructor releases
              them.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button onClick={() => router.push("/student/quizzes")}>Back to My Quizzes</Button>
              <Button variant="secondary" onClick={() => router.push("/student/results")}>
                View My Results
              </Button>
            </div>
          </div>
        </div>
        <WptcAiCompanion
          mood="submitted"
          tabSwitchCount={tabSwitchCount}
          locale={locale}
          assistantName={assistantName}
          attemptId={attemptId}
        />
      </main>
    );
  }

  const progressPercent = counts.total > 0 ? Math.round((counts.answered / counts.total) * 100) : 0;

  const navSummaryStrip = (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-[8px] border border-[var(--status-success)]/25 bg-[var(--status-success-bg)]/60 px-2 py-2">
          <p className="text-sm font-bold tabular-nums text-[var(--status-success)]">
            {counts.answered}
          </p>
          <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">
            Answered
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/70 px-2 py-2">
          <p className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
            {counts.unanswered}
          </p>
          <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">
            Unanswered
          </p>
        </div>
        <div className="rounded-[8px] border border-[var(--status-warning)]/25 bg-[var(--status-warning-bg)]/60 px-2 py-2">
          <p className="text-sm font-bold tabular-nums text-[var(--status-warning)]">
            {counts.flagged}
          </p>
          <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">
            Flagged
          </p>
        </div>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>Progress</span>
          <span className="font-medium tabular-nums text-[var(--text-secondary)]">
            {progressPercent}%
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Examination completion progress"
        >
          <div
            className="h-full rounded-full bg-[var(--status-success)] transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );

  const navLegend = (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-secondary)]">
      <span className="inline-flex items-center gap-1.5">
        <span
          className="h-3 w-3 rounded-[4px] border-2 border-[var(--brand-primary)] bg-[var(--bg-surface)]"
          aria-hidden="true"
        />
        Current
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className="h-3 w-3 rounded-[4px] border border-[var(--status-success)]/50 bg-[var(--status-success-bg)]"
          aria-hidden="true"
        />
        Answered
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className="h-3 w-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)]"
          aria-hidden="true"
        />
        Unanswered
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Flag
          className="h-3 w-3 fill-[var(--status-danger)] text-[var(--status-danger)]"
          aria-hidden="true"
        />
        Flagged
      </span>
    </div>
  );

  const navGrid = (
    <div className="grid grid-cols-5 gap-2">
      {questions.map((q, idx) => {
        const answered = hasAnswer(q.questionId);
        const flagged = answers[q.questionId]?.isFlagged ?? false;
        const current = !showSummary && idx === currentIndex;
        const onCurrentPage = !showSummary && safePageSize > 1 && idx >= pageStart && idx < pageEnd;
        return (
          <button
            key={q.questionId}
            type="button"
            onClick={() => goToQuestion(idx)}
            aria-current={current ? "step" : undefined}
            aria-label={`Question ${idx + 1}${answered ? ", answered" : ", not yet answered"}${flagged ? ", flagged" : ""}${current ? ", current" : ""}`}
            className={cn(
              "relative flex h-10 items-center justify-center rounded-[8px] border text-sm font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2",
              answered
                ? "border-[var(--status-success)]/50 bg-[var(--status-success-bg)] font-semibold text-[var(--status-success)] hover:border-[var(--status-success)]"
                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--brand-primary)]/50 hover:bg-[var(--bg-muted)]",
              onCurrentPage && !current && "border-[var(--brand-primary)]/60",
              current &&
                "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)] ring-offset-1",
            )}
          >
            {idx + 1}
            {flagged ? (
              <Flag
                className="absolute -top-1 -right-1 h-3.5 w-3.5 fill-[var(--status-danger)] text-[var(--status-danger)] drop-shadow-xs"
                aria-hidden="true"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  const saveIndicator = (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        syncStatus === "saved" &&
          "border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]",
        (syncStatus === "saving" || syncStatus === "reconnecting") &&
          "border-[var(--brand-primary)]/25 bg-[var(--status-info-bg)] text-[var(--status-info)]",
        syncStatus === "offline" &&
          "border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
      )}
    >
      {syncStatus === "saving" || syncStatus === "reconnecting" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : syncStatus === "offline" ? (
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span className="whitespace-nowrap">
        {syncStatus === "saving"
          ? "Saving..."
          : syncStatus === "reconnecting"
            ? "Reconnecting..."
            : syncStatus === "offline"
              ? "Save failed — Retrying"
              : "Saved"}
      </span>
    </span>
  );

  const timerPill = (
    <div
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-sm font-semibold tabular-nums transition-colors",
        timerState === "normal" &&
          "border-[var(--border-strong)] bg-[var(--bg-muted)] text-[var(--text-primary)]",
        timerState === "warning" &&
          "border-[var(--status-warning)]/60 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
        (timerState === "danger" || timerState === "expired") &&
          "border-[var(--status-danger)]/70 bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
      )}
    >
      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{timerState === "expired" ? "Time's Up" : formatTimer(remainingSeconds)}</span>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[var(--bg-page)]">
      {/* Compact Horizontal Top Examination Toolbar */}
      <header
        data-wptc-protected="header"
        className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 shadow-xs backdrop-blur-sm"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          {/* Left: Logo + Institution + Course + Exam Title */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="hidden shrink-0 rounded-[8px] bg-white px-2 py-1 ring-1 ring-black/5 sm:block">
              <Image
                src={COLLEGE_INFO.logoPath}
                alt={`${COLLEGE_INFO.fullName} logo`}
                width={110}
                height={28}
                priority
                className="h-7 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--text-muted)]">
                <span className="hidden font-semibold text-[var(--brand-primary)] sm:inline">
                  {COLLEGE_INFO.fullName}
                </span>
                <span className="hidden sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="truncate">{courseLabel}</span>
              </div>
              <h1 className="truncate text-sm font-semibold text-[var(--text-primary)] sm:text-[15px]">
                {quizTitle}
              </h1>
            </div>
          </div>

          {/* Right: Student Info + Autosave + Server-authoritative Timer */}
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <div className="hidden border-r border-[var(--border-subtle)] pr-3 text-right text-xs lg:block">
              <p className="max-w-[180px] truncate font-medium text-[var(--text-primary)]">
                {studentName}
              </p>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">{studentIdLabel}</p>
            </div>
            {saveIndicator}
            {timerPill}
          </div>
        </div>
      </header>

      {/* Recovery Notice */}
      {showRecoveryBanner ? (
        <div className="mx-auto mt-3 w-full max-w-[1440px] px-4 sm:px-6">
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] px-4 py-2.5 text-xs text-[var(--status-success)]"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Examination resumed. Your previously saved answers and original remaining time have
              been restored.
            </span>
            <button
              type="button"
              onClick={() => setShowRecoveryBanner(false)}
              aria-label="Dismiss recovery notice"
              className="rounded p-1 hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-success)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Security / Status Warning Strip */}
      {warningMessage ? (
        <div
          role="alert"
          className="border-b border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-4 py-2 text-center text-xs font-medium text-[var(--status-warning)]"
        >
          <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          {warningMessage}
        </div>
      ) : null}

      {/* Main Three-Column Examination Workspace */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 px-4 py-5 sm:px-6 md:grid-cols-[190px_minmax(0,1fr)] md:items-start lg:grid-cols-[200px_minmax(0,1fr)_280px] lg:gap-5 lg:py-6">
        {/* LEFT PANEL — Question Information & WPTC AI Companion */}
        {!showSummary && currentQuestion ? (
          <aside
            data-wptc-protected="info"
            className="space-y-4 md:sticky md:top-20"
            aria-label="Question information"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-xs md:flex-col md:items-stretch md:gap-3.5 md:p-4">
              {safePageSize === 1 ? (
                <>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Question {currentIndex + 1}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">of {questions.length}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-start md:gap-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                        currentAnswered
                          ? "border-[var(--status-success)]/35 bg-[var(--status-success-bg)] text-[var(--status-success)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)]",
                      )}
                    >
                      {currentAnswered ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                      {currentAnswered ? "Answered" : "Not yet answered"}
                    </span>

                    <p className="text-xs text-[var(--text-secondary)]">
                      <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                        {currentQuestion.marks}
                      </span>{" "}
                      {currentQuestion.marks === 1 ? "mark" : "marks"}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-pressed={currentFlagged}
                    onClick={() => toggleFlag(currentQuestion.questionId)}
                    className={cn(
                      "inline-flex h-9 items-center justify-center gap-1.5 rounded-[8px] border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-1 md:w-full",
                      currentFlagged
                        ? "border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:border-[var(--status-danger)]"
                        : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)]/40 hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                    )}
                  >
                    <Flag
                      className={cn("h-3.5 w-3.5", currentFlagged && "fill-current")}
                      aria-hidden="true"
                    />
                    <span>{currentFlagged ? "Flagged" : "Flag question"}</span>
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Page {currentPage + 1} of {totalPages}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Questions {pageStart + 1}–{pageEnd} of {questions.length}
                    </p>
                  </div>
                  <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                    <p>
                      <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                        {pageAnsweredCount} / {pageQuestions.length}
                      </span>{" "}
                      answered on page
                    </p>
                    <p>
                      <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                        {pageTotalMarks}
                      </span>{" "}
                      {pageTotalMarks === 1 ? "mark" : "marks"} on page
                    </p>
                  </div>
                </>
              )}
            </div>
          </aside>
        ) : (
          <div className="hidden lg:block" aria-hidden="true" />
        )}

        {/* CENTER PANEL — Main Question & Answers (or Attempt Summary) */}
        <main data-wptc-protected="main" className="min-w-0">
          {showSummary ? (
            <section className="space-y-5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                    Summary of Attempt
                  </h2>
                  <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                    Review your status before submitting your examination.
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setShowSummary(false)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Return to Question {currentIndex + 1}
                </Button>
              </div>

              {navSummaryStrip}

              <div className="overflow-x-auto rounded-[10px] border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-[var(--bg-muted)]/60">
                    <tr className="border-b border-[var(--border-subtle)] text-xs uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="px-4 py-2.5 font-medium">Question</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Flag</th>
                      <th className="px-4 py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {questions.map((q, idx) => {
                      const answered = hasAnswer(q.questionId);
                      const flagged = answers[q.questionId]?.isFlagged ?? false;
                      return (
                        <tr key={q.questionId} className="hover:bg-[var(--bg-muted)]/35">
                          <td className="px-4 py-2.5 font-medium tabular-nums text-[var(--text-primary)]">
                            Question {idx + 1}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                                answered
                                  ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                                  : "bg-[var(--bg-muted)] text-[var(--text-secondary)]",
                              )}
                            >
                              {answered ? "Answered" : "Not yet answered"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            {flagged ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--status-danger)]">
                                <Flag className="h-3 w-3 fill-current" aria-hidden="true" />
                                Flagged
                              </span>
                            ) : (
                              <span className="text-xs text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => goToQuestion(idx)}
                              className="text-xs font-semibold text-[var(--brand-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                            >
                              Review
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <Button variant="secondary" onClick={() => setShowSummary(false)}>
                  Return to Examination
                </Button>
                <Button size="lg" onClick={openFinishDialog}>
                  Finish Attempt
                </Button>
              </div>
            </section>
          ) : pageQuestions.length > 0 ? (
            <div className="space-y-4">
              {pageQuestions.map((qItem, offset) => {
                const qIdx = pageStart + offset;
                const qAnswer = answers[qItem.questionId];
                const qAnswered = hasAnswer(qItem.questionId);
                const qFlagged = qAnswer?.isFlagged ?? false;
                const qTypeMeta = QUESTION_TYPE_LABELS[qItem.type] ?? { label: "Question" };
                return (
                  <section
                    key={qItem.questionId}
                    id={`exam-q-${qIdx}`}
                    className="scroll-mt-24 overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs"
                  >
                    {/* Question Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--brand-primary-soft)]/55 px-5 py-3 sm:px-6">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--brand-primary)]">
                          Question {qIdx + 1}
                        </span>
                        <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]">
                          {qTypeMeta.label}
                        </span>
                        {safePageSize > 1 ? (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                              qAnswered
                                ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                                : "bg-[var(--bg-surface)] text-[var(--text-muted)]",
                            )}
                          >
                            {qAnswered ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                            {qAnswered ? "Answered" : "Unanswered"}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-[var(--text-muted)]">
                          {qItem.marks} {qItem.marks === 1 ? "mark" : "marks"}
                        </span>
                        {safePageSize > 1 ? (
                          <button
                            type="button"
                            aria-pressed={qFlagged}
                            onClick={() => toggleFlag(qItem.questionId)}
                            className={cn(
                              "inline-flex h-7 items-center gap-1 rounded-[6px] border px-2 text-[11px] font-medium transition-colors",
                              qFlagged
                                ? "border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]",
                            )}
                          >
                            <Flag
                              className={cn("h-3 w-3", qFlagged && "fill-current")}
                              aria-hidden="true"
                            />
                            <span>{qFlagged ? "Flagged" : "Flag"}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Question Body & Answer Options */}
                    <div className="p-5 sm:p-6">
                      {quizInstructions && qIdx === 0 ? (
                        <div className="mb-4 rounded-[8px] border border-[var(--brand-primary)]/20 bg-[var(--brand-primary-soft)]/35 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Instructions:{" "}
                          </span>
                          {quizInstructions}
                        </div>
                      ) : null}

                      <div className="text-[15.5px] leading-relaxed text-[var(--text-primary)] sm:text-base">
                        <MathText text={qItem.stem} />
                      </div>

                      {qTypeMeta.hint ? (
                        <p className="mt-2 text-xs text-[var(--text-muted)]">{qTypeMeta.hint}</p>
                      ) : null}

                      {qItem.mediaId ? (
                        <div className="mt-4">
                          {/* biome-ignore lint/performance/noImgElement: authenticated API media route */}
                          <img
                            src={`/api/v1/media/${qItem.mediaId}`}
                            alt="Question attachment"
                            className="max-h-80 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/30 object-contain"
                          />
                        </div>
                      ) : null}

                      <div className="mt-5 space-y-2.5">
                        {qItem.type === "SINGLE_CHOICE" || qItem.type === "TRUE_FALSE" ? (
                          <fieldset className="space-y-2.5">
                            <legend className="sr-only">
                              Answer options for question {qIdx + 1}
                            </legend>
                            {qItem.options.map((opt) => {
                              const checked = qAnswer?.answerJson === opt.optionKey;
                              return (
                                <label
                                  key={opt.optionKey}
                                  className={cn(
                                    "group flex min-h-[52px] cursor-pointer items-center gap-3.5 rounded-[10px] border px-4 py-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-[var(--brand-primary)] focus-within:ring-offset-1",
                                    checked
                                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary-soft)]/70 text-[var(--text-primary)] shadow-2xs"
                                      : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--brand-primary)]/50 hover:bg-[var(--bg-muted)]/55",
                                  )}
                                >
                                  <input
                                    type="radio"
                                    name={`q-${qItem.questionId}`}
                                    checked={checked}
                                    onChange={() => {
                                      setCurrentIndex(qIdx);
                                      updateAnswer(qItem.questionId, opt.optionKey);
                                    }}
                                    className="sr-only"
                                  />
                                  <span
                                    className={cn(
                                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                                      checked
                                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]"
                                        : "border-[var(--border-strong)] bg-[var(--bg-surface)] group-hover:border-[var(--brand-primary)]/60",
                                    )}
                                    aria-hidden="true"
                                  >
                                    {checked ? (
                                      <span className="h-2 w-2 rounded-full bg-white" />
                                    ) : null}
                                  </span>
                                  <span
                                    className={cn(
                                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-semibold",
                                      checked
                                        ? "bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]"
                                        : "bg-[var(--bg-muted)] text-[var(--text-secondary)]",
                                    )}
                                  >
                                    {opt.optionKey}
                                  </span>
                                  <span className="min-w-0 flex-1 leading-snug">
                                    <MathText text={opt.text} />
                                  </span>
                                </label>
                              );
                            })}
                          </fieldset>
                        ) : qItem.type === "MULTIPLE_CHOICE" ? (
                          <fieldset className="space-y-2.5">
                            <legend className="sr-only">
                              Multiple select options for question {qIdx + 1}
                            </legend>
                            {qItem.options.map((opt) => {
                              const selected = Array.isArray(qAnswer?.answerJson)
                                ? (qAnswer.answerJson as string[])
                                : [];
                              const checked = selected.includes(opt.optionKey);
                              return (
                                <label
                                  key={opt.optionKey}
                                  className={cn(
                                    "group flex min-h-[52px] cursor-pointer items-center gap-3.5 rounded-[10px] border px-4 py-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-[var(--brand-primary)] focus-within:ring-offset-1",
                                    checked
                                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary-soft)]/70 text-[var(--text-primary)] shadow-2xs"
                                      : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--brand-primary)]/50 hover:bg-[var(--bg-muted)]/55",
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setCurrentIndex(qIdx);
                                      const next = checked
                                        ? selected.filter((k) => k !== opt.optionKey)
                                        : [...selected, opt.optionKey];
                                      updateAnswer(qItem.questionId, next);
                                    }}
                                    className="sr-only"
                                  />
                                  <span
                                    className={cn(
                                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border-2 transition-colors",
                                      checked
                                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                        : "border-[var(--border-strong)] bg-[var(--bg-surface)] group-hover:border-[var(--brand-primary)]/60",
                                    )}
                                    aria-hidden="true"
                                  >
                                    {checked ? <Check className="h-3.5 w-3.5" /> : null}
                                  </span>
                                  <span
                                    className={cn(
                                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-semibold",
                                      checked
                                        ? "bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]"
                                        : "bg-[var(--bg-muted)] text-[var(--text-secondary)]",
                                    )}
                                  >
                                    {opt.optionKey}
                                  </span>
                                  <span className="min-w-0 flex-1 leading-snug">
                                    <MathText text={opt.text} />
                                  </span>
                                </label>
                              );
                            })}
                          </fieldset>
                        ) : qItem.type === "MATCHING" ? (
                          <div className="space-y-3">
                            {qItem.options.map((opt) => {
                              const pairs =
                                qAnswer?.answerJson &&
                                typeof qAnswer.answerJson === "object" &&
                                !Array.isArray(qAnswer.answerJson)
                                  ? (qAnswer.answerJson as Record<string, string>)
                                  : {};
                              return (
                                <div
                                  key={opt.optionKey}
                                  className="flex flex-col gap-2.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="flex items-start gap-2.5 text-sm">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-[var(--bg-muted)] font-mono text-xs font-semibold text-[var(--text-secondary)]">
                                      {opt.optionKey}
                                    </span>
                                    <span className="pt-0.5 leading-snug">
                                      <MathText text={opt.text} />
                                    </span>
                                  </div>
                                  <select
                                    aria-label={`Match for ${opt.optionKey}`}
                                    value={pairs[opt.optionKey] ?? ""}
                                    onChange={(e) => {
                                      setCurrentIndex(qIdx);
                                      updateAnswer(qItem.questionId, {
                                        ...pairs,
                                        [opt.optionKey]: e.target.value,
                                      });
                                    }}
                                    className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] sm:min-w-[200px]"
                                  >
                                    <option value="">Choose match...</option>
                                    {(qItem.matchChoices ?? []).map((choice) => (
                                      <option key={choice} value={choice}>
                                        {choice}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            })}
                          </div>
                        ) : qItem.type === "ORDERING" ? (
                          (() => {
                            const defaultOrder = qItem.options.map((o) => o.optionKey);
                            const order =
                              Array.isArray(qAnswer?.answerJson) &&
                              qAnswer.answerJson.length === defaultOrder.length
                                ? (qAnswer.answerJson as string[])
                                : defaultOrder;
                            const optMap = new Map(qItem.options.map((o) => [o.optionKey, o]));
                            const move = (idx: number, dir: -1 | 1) => {
                              const target = idx + dir;
                              if (target < 0 || target >= order.length) return;
                              const next = [...order];
                              const tmp = next[idx] as string;
                              next[idx] = next[target] as string;
                              next[target] = tmp;
                              setCurrentIndex(qIdx);
                              updateAnswer(qItem.questionId, next);
                            };
                            return (
                              <div className="space-y-2.5">
                                {order.map((key, idx) => {
                                  const opt = optMap.get(key);
                                  return (
                                    <div
                                      key={key}
                                      className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 text-sm"
                                    >
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-[var(--bg-muted)] font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                                          {idx + 1}
                                        </span>
                                        <span className="min-w-0 leading-snug">
                                          <MathText text={opt?.text ?? key} />
                                        </span>
                                      </div>
                                      <div className="flex shrink-0 gap-1.5">
                                        <button
                                          type="button"
                                          disabled={idx === 0}
                                          onClick={() => move(idx, -1)}
                                          className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] disabled:opacity-40"
                                          aria-label={`Move item ${idx + 1} up`}
                                        >
                                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={idx === order.length - 1}
                                          onClick={() => move(idx, 1)}
                                          className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] disabled:opacity-40"
                                          aria-label={`Move item ${idx + 1} down`}
                                        >
                                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })()
                        ) : qItem.type === "NUMERIC" ? (
                          <input
                            type="number"
                            step="any"
                            aria-label={`Numeric answer for question ${qIdx + 1}`}
                            value={
                              typeof qAnswer?.answerJson === "string" ||
                              typeof qAnswer?.answerJson === "number"
                                ? String(qAnswer.answerJson)
                                : ""
                            }
                            onChange={(e) => {
                              setCurrentIndex(qIdx);
                              updateAnswer(qItem.questionId, e.target.value, true);
                            }}
                            placeholder="Enter a number"
                            className="h-11 w-full max-w-xs rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                          />
                        ) : qItem.type === "FILL_IN_BLANK" ? (
                          <input
                            type="text"
                            aria-label={`Fill in the blank answer for question ${qIdx + 1}`}
                            value={
                              typeof qAnswer?.answerJson === "string" ? qAnswer.answerJson : ""
                            }
                            onChange={(e) => {
                              setCurrentIndex(qIdx);
                              updateAnswer(qItem.questionId, e.target.value, true);
                            }}
                            placeholder="Type the missing word or phrase"
                            className="h-11 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                          />
                        ) : (
                          <textarea
                            rows={qItem.type === "ESSAY" ? 7 : 3}
                            aria-label={`Response for question ${qIdx + 1}`}
                            value={
                              typeof qAnswer?.answerJson === "string" ? qAnswer.answerJson : ""
                            }
                            onChange={(e) => {
                              setCurrentIndex(qIdx);
                              updateAnswer(qItem.questionId, e.target.value, true);
                            }}
                            placeholder="Type your answer here..."
                            className="w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                          />
                        )}
                      </div>

                      {qAnswered ? (
                        <button
                          type="button"
                          onClick={() => updateAnswer(qItem.questionId, null)}
                          className="mt-4 text-xs font-medium text-[var(--brand-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                        >
                          Clear my choice
                        </button>
                      ) : null}
                    </div>
                  </section>
                );
              })}

              {/* Previous / Next Navigation Controls */}
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={currentPage === 0}
                  onClick={() => goToPage(currentPage - 1)}
                  className="min-w-[128px]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{safePageSize > 1 ? "Previous page" : "Previous"}</span>
                </Button>

                {totalPages > 1 ? (
                  <span className="text-xs font-medium tabular-nums text-[var(--text-muted)]">
                    Page {currentPage + 1} of {totalPages}
                  </span>
                ) : null}

                {currentPage < totalPages - 1 ? (
                  <Button
                    size="lg"
                    onClick={() => goToPage(currentPage + 1)}
                    className="min-w-[128px]"
                  >
                    <span>{safePageSize > 1 ? "Next page" : "Next"}</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button size="lg" onClick={openFinishDialog} className="min-w-[148px]">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Finish Attempt</span>
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </main>

        {/* RIGHT PANEL — Quiz Navigation (Desktop) */}
        <aside data-wptc-protected="nav" className="hidden lg:block" aria-label="Quiz navigation">
          <div className="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col gap-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <LayoutGrid className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                Quiz Navigation
              </h2>
              <button
                type="button"
                onClick={() => setShowSummary((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                {showSummary ? "Back" : "Summary"}
              </button>
            </div>

            <div className="shrink-0">{navSummaryStrip}</div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">{navGrid}</div>
            <div className="shrink-0">{navLegend}</div>

            <Button size="lg" className="w-full shrink-0" onClick={openFinishDialog}>
              Finish Attempt
            </Button>
          </div>
        </aside>
      </div>

      {/* Compact, permanently minimized floating WPTC AI robot */}
      <WptcAiCompanion
        mood={effectiveAssistantMood}
        tabSwitchCount={tabSwitchCount}
        locale={locale}
        assistantName={assistantName}
        attemptId={attemptId}
        isInteracting={isInteracting || showConfirmSubmit}
        className={showConfirmSubmit ? "z-[60]" : undefined}
      />

      {/* Tablet / Mobile Sticky Navigation Trigger */}
      <div className="sticky bottom-0 z-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setMobileNavOpen(true)}>
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span>
              Quiz Navigation ({counts.answered}/{counts.total})
            </span>
          </Button>
          <Button onClick={openFinishDialog} className="shrink-0">
            Finish Attempt
          </Button>
        </div>
      </div>

      {/* Tablet / Mobile Quiz Navigation Drawer */}
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/45 backdrop-blur-[2px] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-nav-title"
        >
          <button
            type="button"
            aria-label="Close navigation drawer"
            onClick={() => setMobileNavOpen(false)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative z-10 max-h-[85vh] w-full space-y-4 overflow-y-auto rounded-t-[16px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2
                id="mobile-nav-title"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"
              >
                <LayoutGrid className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                Quiz Navigation
              </h2>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {navSummaryStrip}
            {navGrid}
            {navLegend}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                variant="secondary"
                onClick={() => {
                  setShowSummary(true);
                  setMobileNavOpen(false);
                }}
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                View Summary
              </Button>
              <Button onClick={openFinishDialog}>Finish Attempt</Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Finish Attempt Confirmation Dialog */}
      {showConfirmSubmit ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
        >
          <button
            type="button"
            aria-label="Return to examination"
            disabled={submitting}
            onClick={() => setShowConfirmSubmit(false)}
            className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
          />
          <div
            data-wptc-protected="confirm-dialog"
            className="relative z-10 w-full max-w-lg overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
          >
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-6 py-5 text-center">
              <span
                className={cn(
                  "mx-auto flex h-12 w-12 items-center justify-center rounded-full border",
                  counts.unanswered > 0
                    ? "border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "border-[var(--brand-primary)]/25 bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
                )}
              >
                {counts.unanswered > 0 ? (
                  <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                )}
              </span>
              <h2
                id="confirm-submit-title"
                className="mt-3 text-lg font-semibold text-[var(--text-primary)]"
              >
                Finish Attempt?
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Once submitted, you cannot change your answers for this attempt.
              </p>
            </div>

            <div className="space-y-4 px-6 py-5">
              <dl className="grid grid-cols-2 gap-2.5 text-center text-sm sm:grid-cols-4">
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-2.5">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Total
                  </dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                    {counts.total}
                  </dd>
                </div>
                <div className="rounded-[8px] border border-[var(--status-success)]/25 bg-[var(--status-success-bg)]/60 p-2.5">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">
                    Answered
                  </dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--status-success)]">
                    {counts.answered}
                  </dd>
                </div>
                <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 p-2.5">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Unanswered
                  </dt>
                  <dd
                    className={cn(
                      "mt-0.5 text-lg font-bold tabular-nums",
                      counts.unanswered > 0
                        ? "text-[var(--status-warning)]"
                        : "text-[var(--text-primary)]",
                    )}
                  >
                    {counts.unanswered}
                  </dd>
                </div>
                <div className="rounded-[8px] border border-[var(--status-warning)]/25 bg-[var(--status-warning-bg)]/60 p-2.5">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)]">
                    Flagged
                  </dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-[var(--status-warning)]">
                    {counts.flagged}
                  </dd>
                </div>
              </dl>

              {counts.unanswered > 0 ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[8px] border border-[var(--status-warning)]/35 bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    You still have <strong>{counts.unanswered}</strong> unanswered{" "}
                    {counts.unanswered === 1 ? "question" : "questions"}. You can return to review
                    them before submitting.
                  </span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => {
                    setShowConfirmSubmit(false);
                    flashAssistantMood("finish_return", 4_500);
                  }}
                >
                  Return to Examination
                </Button>
                <Button type="button" disabled={submitting} onClick={() => void handleSubmitExam()}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    "Confirm Submission"
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
