import { ArrowLeft, Bell, User } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { Badge } from "@/components/ui/badge";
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
      type: true,
      title: true,
      body: true,
      linkUrl: true,
      readAt: true,
      createdAt: true,
    },
  });

  const unreadCount = notifications.filter((n) => n.readAt === null).length;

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
      rightBlock={
        <div className="space-y-4">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Summary</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-[var(--text-secondary)]">Total shown</dt>
                <dd className="font-medium tabular-nums text-[var(--text-primary)]">
                  {notifications.length}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--text-secondary)]">Unread</dt>
                <dd>
                  <Badge tone={unreadCount > 0 ? "info" : "neutral"}>{unreadCount}</Badge>
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Quick links</h2>
            <div className="mt-3 space-y-2">
              <Link
                href={roleHomePath(session.user.role)}
                className="flex items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]/50"
              >
                <ArrowLeft className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                Back to Dashboard
              </Link>
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]/50"
              >
                <User className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                My Profile
              </Link>
            </div>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                    Notifications
                  </h1>
                  {unreadCount > 0 ? (
                    <Badge tone="info">{unreadCount} unread</Badge>
                  ) : (
                    <Badge tone="success">All caught up</Badge>
                  )}
                </div>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Quiz approvals, schedule updates, released results, and system notices.
                </p>
              </div>
            </div>
          </div>

          <NotificationsList
            items={notifications.map((n) => ({
              id: n.id,
              type: n.type,
              title: n.title,
              body: n.body,
              linkUrl: n.linkUrl,
              readAt: n.readAt ? n.readAt.toISOString() : null,
              createdAt: n.createdAt.toISOString(),
            }))}
          />
        </section>
      </div>
    </AppShell>
  );
}
