"use client";

import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { COLLEGE_INFO } from "@/lib/constants";

export interface NotificationRow {
  id: string;
  type?: string;
  title: string;
  body: string;
  linkUrl?: string | null;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsList({ items }: { items: NotificationRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const hasUnread = items.some((n) => n.readAt === null);

  function notifyBadgeRefresh() {
    window.dispatchEvent(new Event("wpcsc:notifications-updated"));
  }

  async function markOne(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
      if (res.ok) {
        notifyBadgeRefresh();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function markAll() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/notifications/read-all", { method: "POST" });
      if (res.ok) {
        notifyBadgeRefresh();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="mt-6 flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)] px-4 py-12 text-center">
        <Bell className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">No notifications yet</p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Quiz approvals, schedule updates, and released results will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {hasUnread ? (
        <div className="flex justify-end">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void markAll()}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Mark all as read</span>
          </Button>
        </div>
      ) : null}

      <ul className="divide-y divide-[var(--border-subtle)]">
        {items.map((n) => (
          <li
            key={n.id}
            className={`rounded-[6px] px-2 py-3 transition-colors ${
              n.readAt ? "" : "bg-[var(--brand-primary-soft)]/40"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p
                  className={
                    n.readAt
                      ? "text-sm text-[var(--text-secondary)]"
                      : "text-sm font-semibold text-[var(--text-primary)]"
                  }
                >
                  {n.title}
                </p>
                <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{n.body}</p>
                {n.linkUrl ? (
                  <Link
                    href={n.linkUrl}
                    onClick={() => {
                      if (!n.readAt) void markOne(n.id);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
                  >
                    <span>Open</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <time className="text-xs text-[var(--text-muted)]">
                  {new Intl.DateTimeFormat("en-ET", {
                    timeZone: COLLEGE_INFO.timezone,
                    dateStyle: "short",
                    timeStyle: "short",
                  }).format(new Date(n.createdAt))}
                </time>
                {!n.readAt ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void markOne(n.id)}
                    className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
                  >
                    Mark as read
                  </button>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
