import { AppShell } from "@/components/layout/app-shell";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { requirePageAuth } from "@/lib/auth/guards";
import { roleHomePath, roleLabel } from "@/lib/auth/session";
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
        <NotificationsList
          items={notifications.map((n) => ({
            id: n.id,
            title: n.title,
            body: n.body,
            readAt: n.readAt ? n.readAt.toISOString() : null,
            createdAt: n.createdAt.toISOString(),
          }))}
        />
      </div>
    </AppShell>
  );
}
