import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireApiRole } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";
import { instructorOwnsCourse } from "@/lib/question-validation";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(["INSTRUCTOR", "DEPT_HEAD"]);
  if (auth.error) return auth.error;

  const { id: quizId } = await context.params;
  if (!uuidSchema.safeParse(quizId).success) return apiError(400, "BAD_REQUEST", "Invalid ID.");

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: { id: true, courseId: true, course: { select: { departmentId: true } } },
  });
  if (!quiz) return apiError(404, "NOT_FOUND", "Quiz not found.");

  if (auth.session.user.role === "INSTRUCTOR") {
    if (!(await instructorOwnsCourse(auth.session.user.id, quiz.courseId))) {
      return apiError(403, "FORBIDDEN", "Not allowed.");
    }
  } else if (quiz.course.departmentId !== auth.session.user.departmentId) {
    return apiError(403, "FORBIDDEN", "Not allowed.");
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      request.signal.addEventListener("abort", () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      });

      const sendSnapshot = async () => {
        if (closed) return;
        const attempts = await db.attempt.findMany({
          where: { quizId },
          select: {
            id: true,
            status: true,
            deadlineAt: true,
            submittedAt: true,
            lastActivityAt: true,
            student: { select: { fullName: true, studentId: true } },
            _count: { select: { answers: true, events: true } },
          },
          orderBy: { startedAt: "desc" },
        });
        const payload = JSON.stringify({
          timestamp: new Date().toISOString(),
          attempts,
        });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
      };

      await sendSnapshot();
      const interval = setInterval(() => {
        if (closed) {
          clearInterval(interval);
          return;
        }
        void sendSnapshot();
      }, 5000);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
