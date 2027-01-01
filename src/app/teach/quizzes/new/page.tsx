import { AppShell } from "@/components/layout/app-shell";
import { ManageQuizWorkspace } from "@/components/teach/manage-quiz-workspace";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getInstructorCourseIds } from "@/lib/question-validation";

export const dynamic = "force-dynamic";

export default async function ManageQuizPage() {
  const session = await requirePageRole(["INSTRUCTOR"]);
  const courseIds = await getInstructorCourseIds(session.user.id);

  const [courses, quizzes] = await Promise.all([
    courseIds.length > 0
      ? db.course.findMany({
          where: { id: { in: courseIds }, archivedAt: null },
          orderBy: { code: "asc" },
          select: {
            id: true,
            code: true,
            title: true,
            sections: {
              where: { archivedAt: null },
              select: { id: true, code: true, name: true },
              orderBy: { code: "asc" },
            },
            questions: {
              where: { archivedAt: null },
              orderBy: { updatedAt: "desc" },
              take: 100,
              select: {
                id: true,
                type: true,
                difficulty: true,
                versions: { orderBy: { versionNo: "desc" }, take: 1, select: { stem: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    db.quiz.findMany({
      where: { creatorId: session.user.id, archivedAt: null },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        status: true,
        openAt: true,
        course: { select: { code: true } },
        creator: { select: { fullName: true } },
        assignments: {
          select: { section: { select: { code: true } } },
        },
        _count: { select: { attempts: true } },
        approvals: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { comment: true },
        },
      },
    }),
  ]);

  return (
    <AppShell
      user={{
        id: session.user.id,
        fullName: session.user.fullName,
        role: session.user.role,
        roleLabel: roleLabel(session.user.role),
        email: session.user.email,
        studentId: session.user.studentId,
      }}
      breadcrumbs={[{ label: "Instructor", href: "/teach" }, { label: "Manage Quiz" }]}
    >
      <ManageQuizWorkspace
        courses={courses.map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title,
          sections: c.sections,
          questions: c.questions.map((q) => ({
            id: q.id,
            type: q.type,
            difficulty: q.difficulty,
            stem: q.versions[0]?.stem ?? "",
          })),
        }))}
        quizzes={quizzes.map((q) => ({
          id: q.id,
          title: q.title,
          status: q.status,
          courseCode: q.course.code,
          sectionsLabel: q.assignments.map((a) => a.section.code).join(", "),
          instructorName: q.creator.fullName,
          dateLabel: q.openAt.toISOString().slice(0, 10),
          attemptCount: q._count.attempts,
          lastComment: q.approvals[0]?.comment ?? null,
        }))}
      />
    </AppShell>
  );
}
