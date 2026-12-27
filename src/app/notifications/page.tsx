import { Bell } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageAuth } from "@/lib/auth/guards";
import { roleHomePath, roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requirePageAuth();
  const notifications = await db.notification.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      title: true,
      body: true,
      type: true,
      readAt: true,
      createdAt: true,
    },
  });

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
        { label: "Notifications" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Notifications</h1>

        {notifications.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-12 text-center">
            <Bell className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
              No notifications yet
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Quiz approvals, schedule updates, and released results will appear here.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
            {notifications.map((n) => (
              <li key={n.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">{n.title}</p>
                    <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{n.body}</p>
                  </div>
                  <time className="shrink-0 text-xs text-[var(--text-muted)]">
                    {new Intl.DateTimeFormat("en-ET", {
                      timeZone: COLLEGE_INFO.timezone,
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(n.createdAt)}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
