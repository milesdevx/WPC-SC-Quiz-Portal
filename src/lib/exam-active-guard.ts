import { redirect } from "next/navigation";
import { AttemptStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/**
 * Server-side exam lock: if a student currently has an unexpired IN_PROGRESS
 * attempt, redirect them back to that active exam page so manual URL entry
 * or cached navigation cannot exit the exam before submission.
 */
export async function redirectIfActiveExam(studentId: string): Promise<void> {
  const active = await db.attempt.findFirst({
    where: {
      studentId,
      status: AttemptStatus.IN_PROGRESS,
      deadlineAt: { gt: new Date() },
    },
    orderBy: { startedAt: "desc" },
    select: { id: true },
  });

  if (active) {
    redirect(`/student/attempts/${active.id}`);
  }
}
