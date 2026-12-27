import { AppShell } from "@/components/layout/app-shell";
import { QuizBuilderForm } from "@/components/teach/quiz-builder-form";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getInstructorCourseIds } from "@/lib/question-validation";

export const dynamic = "force-dynamic";

export default async function NewQuizPage() {
  const session = await requirePageRole(["INSTRUCTOR"]);
  const courseIds = await getInstructorCourseIds(session.user.id);

  const courses =
    courseIds.length > 0
      ? await db.course.findMany({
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
      : [];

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
      breadcrumbs={[{ label: "Instructor", href: "/teach" }, { label: "New quiz" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Create quiz</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Configure settings, assign sections, and choose fixed or random questions.
        </p>
        <QuizBuilderForm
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
        />
      </div>
    </AppShell>
  );
}
