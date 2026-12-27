import { CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageAuth } from "@/lib/auth/guards";
import { roleHomePath, roleLabel } from "@/lib/auth/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await requirePageAuth();
  const department = session.user.departmentId
    ? await db.department.findUnique({
        where: { id: session.user.departmentId },
        select: { name: true, code: true },
      })
    : null;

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
      breadcrumbs={[
        { label: "Dashboard", href: roleHomePath(session.user.role) },
        { label: "Profile" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              {session.user.fullName}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{roleLabel(session.user.role)}</p>
          </div>
          <Badge tone="success" icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}>
            {session.user.status}
          </Badge>
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Email
            </dt>
            <dd className="mt-1 text-sm text-[var(--text-primary)]">
              {session.user.email ?? "Not set"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Student ID
            </dt>
            <dd className="mt-1 text-sm text-[var(--text-primary)]">
              {session.user.studentId ?? "Not applicable"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Department
            </dt>
            <dd className="mt-1 text-sm text-[var(--text-primary)]">
              {department ? `${department.name} (${department.code})` : "Institution-wide"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Language preference
            </dt>
            <dd className="mt-1 text-sm text-[var(--text-primary)]">
              {session.user.preferredLocale === "am" ? "Amharic" : "English"}
            </dd>
          </div>
        </dl>
      </div>
    </AppShell>
  );
}
