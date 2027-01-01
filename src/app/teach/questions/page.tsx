import { AppShell } from "@/components/layout/app-shell";
import { QuestionBankManager } from "@/components/teach/question-bank-manager";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { buildAuthorizedCourseWhere } from "@/lib/question-bank-import";
import { getInstructorCourseIds } from "@/lib/question-validation";

export const dynamic = "force-dynamic";

export default async function QuestionBankPage() {
  const session = await requirePageRole(["INSTRUCTOR", "DEPT_HEAD", "ADMIN", "SUPERADMIN"]);
  const role = session.user.role;
  const canEdit = role === "INSTRUCTOR";

  const instructorCourseIds =
    role === "INSTRUCTOR" ? await getInstructorCourseIds(session.user.id) : [];

  const courseWhere = buildAuthorizedCourseWhere(session.user, instructorCourseIds);

  const courseRows = await db.course.findMany({
    where: courseWhere,
    select: {
      id: true,
      code: true,
      title: true,
      _count: { select: { quizzes: true } },
      sections: {
        where: { archivedAt: null },
        select: {
          teachingAssignments: {
            select: { instructor: { select: { fullName: true } } },
          },
        },
      },
    },
    orderBy: { code: "asc" },
  });

  const courses = courseRows.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    quizCount: r._count.quizzes,
    instructorNames: Array.from(
      new Set(r.sections.flatMap((s) => s.teachingAssignments.map((i) => i.instructor.fullName))),
    ),
  }));

  const courseIds = courses.map((c) => c.id);
  const questions =
    courseIds.length > 0
      ? await db.question.findMany({
          where: { courseId: { in: courseIds }, archivedAt: null },
          orderBy: { updatedAt: "desc" },
          take: 50,
          select: {
            id: true,
            type: true,
            difficulty: true,
            currentVersionNo: true,
            course: { select: { id: true, code: true, title: true } },
            topic: { select: { name: true } },
            tags: { select: { tag: { select: { name: true } } } },
            versions: {
              orderBy: { versionNo: "desc" },
              take: 1,
              select: { stem: true, marks: true },
            },
          },
        })
      : [];

  const roleHome =
    role === "SUPERADMIN"
      ? { label: "Superadmin", href: "/super/settings" }
      : role === "ADMIN"
        ? { label: "Admin", href: "/admin" }
        : role === "DEPT_HEAD"
          ? { label: "Department Head", href: "/head" }
          : { label: "Instructor", href: "/teach" };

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
      breadcrumbs={[roleHome, { label: "Question bank" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <QuestionBankManager
          courses={courses}
          canEdit={canEdit}
          canImportFromQuizzes={courses.length > 0}
          items={questions.map((q) => ({
            id: q.id,
            type: q.type,
            difficulty: q.difficulty,
            currentVersionNo: q.currentVersionNo,
            course: q.course,
            topic: q.topic,
            tags: q.tags.map((t) => t.tag.name),
            stem: q.versions[0]?.stem ?? "",
            marks: q.versions[0]?.marks.toString() ?? "1",
          }))}
        />
      </div>
    </AppShell>
  );
}
