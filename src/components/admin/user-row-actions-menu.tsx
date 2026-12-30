"use client";

import {
  Ban,
  Eye,
  KeyRound,
  LockOpen,
  LogOut,
  MoreVertical,
  Pencil,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { EditableUserRow } from "@/components/admin/edit-user-drawer";

export function UserRowActionsMenu({
  user,
  actorId,
  actorRole,
  isLocked,
  onEdit,
  onToggleStatus,
  onUnlock,
  onApprove,
  onIssueResetCode,
  onRevokeSessions,
  onArchive,
}: {
  user: EditableUserRow;
  actorId: string;
  actorRole: string;
  isLocked: boolean;
  onEdit: () => void;
  onToggleStatus: () => void;
  onUnlock: () => void;
  onApprove: (decision: "APPROVE" | "REJECT") => void;
  onIssueResetCode: () => void;
  onRevokeSessions: () => void;
  onArchive: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isSelf = user.id === actorId;
  const targetIsPrivileged = user.role === "SUPERADMIN" || user.role === "ADMIN";
  const canManageTarget = actorRole === "SUPERADMIN" || !targetIsPrivileged;

  function toggleMenu() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 208; // w-52
      const estimatedMenuHeight = 260;
      const openUp =
        window.innerHeight - rect.bottom < estimatedMenuHeight && rect.top > estimatedMenuHeight;
      const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
      const top = openUp ? Math.max(8, rect.top - 4) : rect.bottom + 4;
      setPos({ top, left, openUp });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function handleScrollOrResize() {
      setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open]);

  function run(fn: () => void) {
    setOpen(false);
    fn();
  }

  return (
    <div className="inline-block text-left">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${user.fullName}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions for ${user.fullName}`}
          style={{
            position: "fixed",
            top: pos.top,
            left: pos.left,
            transform: pos.openUp ? "translateY(-100%)" : undefined,
          }}
          className="z-50 w-52 overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 shadow-xl"
        >
          <Link
            href={`/admin/users/${user.id}`}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            <Eye className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>View Details</span>
          </Link>

          {canManageTarget ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => run(onEdit)}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Edit User</span>
            </button>
          ) : null}

          {canManageTarget && user.status === "PENDING_APPROVAL" ? (
            <>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onApprove("APPROVE"))}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve Registration</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(() => onApprove("REJECT"))}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reject Registration</span>
              </button>
            </>
          ) : null}

          {canManageTarget ? (
            <>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              {isLocked ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => run(onUnlock)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                >
                  <LockOpen
                    className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <span>Unlock Account</span>
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                onClick={() => run(onIssueResetCode)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Reset Password</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => run(onRevokeSessions)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                <LogOut className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Revoke Sessions</span>
              </button>
            </>
          ) : null}

          {canManageTarget && !isSelf ? (
            <>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              {user.status !== "PENDING_APPROVAL" ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => run(onToggleStatus)}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium ${
                    user.status === "ACTIVE"
                      ? "text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                      : "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  }`}
                >
                  {user.status === "ACTIVE" ? (
                    <>
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Deactivate Account</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Activate Account</span>
                    </>
                  )}
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                onClick={() => run(onArchive)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Account</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
