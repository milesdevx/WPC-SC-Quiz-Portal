"use client";

import {
  Award,
  Bell,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Info,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { COLLEGE_INFO } from "@/lib/constants";
import { cn } from "@/lib/utils";

export interface NotificationRow {
  id: string;
  type?: string;
  title: string;
  body: string;
  linkUrl?: string | null;
  readAt: string | null;
  createdAt: string;
}

function notificationMeta(type?: string) {
  switch (type) {
    case "QUIZ_APPROVED":
      return {
        icon: CheckCircle2,
        tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
      };
    case "QUIZ_REJECTED":
      return {
        icon: XCircle,
        tone: "bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
      };
    case "QUIZ_APPROVAL_REQUESTED":
      return {
        icon: ClipboardCheck,
        tone: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
      };
    case "RESULT_RELEASED":
      return {
        icon: Award,
        tone: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
      };
    case "QUIZ_PUBLISHED":
      return {
        icon: Bell,
        tone: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
      };
    default:
      return {
        icon: Info,
        tone: "bg-[var(--bg-muted)] text-[var(--text-secondary)]",
      };
  }
}

export function NotificationsList({ items }: { items: NotificationRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");

  const unreadCount = useMemo(() => items.filter((n) => n.readAt === null).length, [items]);
  const readCount = items.length - unreadCount;

  const filteredItems = useMemo(() => {
    if (filter === "unread") return items.filter((n) => n.readAt === null);
    if (filter === "read") return items.filter((n) => n.readAt !== null);
    return items;
  }, [items, filter]);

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
      <div className="mt-6 flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-muted)]/40 px-4 py-14 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] shadow-xs">
          <Bell className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
          No notifications yet
        </p>
        <p className="mt-1 max-w-sm text-xs text-[var(--text-muted)]">
          Quiz approvals, schedule updates, and released results will appear here automatically.
        </p>
      </div>
    );
  }

  const tabs: Array<{ key: "all" | "unread" | "read"; label: string; count: number }> = [
    { key: "all", label: "All", count: items.length },
    { key: "unread", label: "Unread", count: unreadCount },
    { key: "read", label: "Read", count: readCount },
  ];

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-1">
          {tabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] tabular-nums",
                    active
                      ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                      : "bg-[var(--bg-surface)]/80 text-[var(--text-muted)]",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {unreadCount > 0 ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void markAll()}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Mark all as read</span>
          </Button>
        ) : null}
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 px-4 py-10 text-center text-sm text-[var(--text-secondary)]">
          No {filter} notifications right now.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filteredItems.map((n) => {
            const meta = notificationMeta(n.type);
            const Icon = meta.icon;
            const unread = n.readAt === null;
            return (
              <li
                key={n.id}
                className={cn(
                  "rounded-[10px] border p-4 transition-colors",
                  unread
                    ? "border-[var(--brand-primary)]/30 bg-[var(--brand-primary-soft)]/35"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)]/30",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      className={cn(
                        "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px]",
                        meta.tone,
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {unread ? (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-[var(--brand-primary)]"
                            aria-hidden="true"
                          />
                        ) : null}
                        <p
                          className={
                            unread
                              ? "truncate text-sm font-semibold text-[var(--text-primary)]"
                              : "truncate text-sm font-medium text-[var(--text-secondary)]"
                          }
                        >
                          {n.title}
                        </p>
                      </div>
                      <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                        {n.body}
                      </p>
                      {n.linkUrl ? (
                        <Link
                          href={n.linkUrl}
                          onClick={() => {
                            if (unread) void markOne(n.id);
                          }}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
                        >
                          <span>Open</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <time className="text-xs tabular-nums text-[var(--text-muted)]">
                      {new Intl.DateTimeFormat("en-ET", {
                        timeZone: COLLEGE_INFO.timezone,
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(n.createdAt))}
                    </time>
                    {unread ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void markOne(n.id)}
                        className="rounded-[6px] border border-[var(--brand-primary)]/30 bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--brand-primary)] transition-colors hover:bg-[var(--brand-primary-soft)] disabled:opacity-60"
                      >
                        Mark as read
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
