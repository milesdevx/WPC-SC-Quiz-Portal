import { UsersManager } from "@/components/admin/users-manager";
import { AppShell } from "@/components/layout/app-shell";
import type { Role, UserStatus } from "@/generated/prisma/client";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string }>;
}) {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const roleParam = sp.role ?? "";
  const statusParam = sp.status ?? "";
  const page = Math.max(1, Number(sp.page ?? "1"));
  const pageSize = 20;

  const validRoles = ["SUPERADMIN", "ADMIN", "DEPT_HEAD", "INSTRUCTOR", "STUDENT"];
  const validStatuses = ["ACTIVE", "PENDING_APPROVAL", "SUSPENDED"];

  const where = {
    archivedAt: null,
    ...(validRoles.includes(roleParam) ? { role: roleParam as Role } : {}),
    ...(validStatuses.includes(statusParam) ? { status: statusParam as UserStatus } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { studentId: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [users, total, departments] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        role: true,
        studentId: true,
        email: true,
        fullName: true,
        status: true,
        lockedUntil: true,
        department: { select: { code: true, name: true } },
      },
    }),
    db.user.count({ where }),
    db.department.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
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
      breadcrumbs={[{ label: "Administration", href: "/admin" }, { label: "Users" }]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <UsersManager
          initialUsers={users.map((u) => ({
            ...u,
            lockedUntil: u.lockedUntil ? u.lockedUntil.toISOString() : null,
          }))}
          departments={departments}
          total={total}
          page={page}
          pageSize={pageSize}
          initialQuery={q}
          initialRole={roleParam}
          initialStatus={statusParam}
          actorRole={session.user.role}
        />
      </div>
    </AppShell>
  );
}
