import { redirect } from "next/navigation";
import { AttemptStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isLeaseExpired } from "@/lib/exam-session-lock";

/**
 * Server-side exam lock: if a student currently has an unexpired IN_PROGRESS
 * attempt with an active (non-expired) session lease, redirect them back to
 * that active exam page so manual URL entry cannot exit an ongoing exam.
 *
 * When a student's previous session lease expired (power failure, browser crash,
 * or server restart), allow pages that render the Recovery Panel to show the
 * attempt summary and "Continue Examination" action instead of blind-redirecting.
 */
export async function redirectIfActiveExam(
  studentId: string,
  options?: { allowRecoveryPanel?: boolean },
): Promise<void> {
  const now = new Date();
  const active = await db.attempt.findFirst({
    where: {
      studentId,
      status: AttemptStatus.IN_PROGRESS,
      deadlineAt: { gt: now },
    },
    orderBy: { startedAt: "desc" },
    select: { id: true, lastActivityAt: true, activeSessionToken: true },
  });

  if (!active) return;

  if (
    options?.allowRecoveryPanel &&
    (!active.activeSessionToken || isLeaseExpired(active.lastActivityAt, now))
  ) {
    return;
  }

  redirect(`/student/attempts/${active.id}`);
}
