"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  UserX,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import {
  type DrawerCampusOption,
  type DrawerDeptOption,
  type DrawerDivisionOption,
  type DrawerLevelOption,
  type DrawerProgramOption,
  type EditableUserRow,
  EditUserDrawer,
} from "@/components/admin/edit-user-drawer";
import { ResetPasswordModal } from "@/components/admin/reset-password-modal";
import { UserRowActionsMenu } from "@/components/admin/user-row-actions-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface UserStats {
  total: number;
  active: number;
  suspended: number;
  locked: number;
  pending: number;
}

export function UsersManager({
  initialUsers,
  stats,
  divisions,
  campuses,
  departments,
  programs,
  levels,
  total,
  page,
  pageSize,
  initialQuery,
  initialRole,
  initialStatus,
  initialDivisionId,
  initialCampusId,
  initialDepartmentId,
  initialProgramId,
  actorId,
  actorRole,
}: {
  initialUsers: EditableUserRow[];
  stats: UserStats;
  divisions: DrawerDivisionOption[];
  campuses: DrawerCampusOption[];
  departments: DrawerDeptOption[];
  programs: DrawerProgramOption[];
  levels: DrawerLevelOption[];
  total: number;
  page: number;
  pageSize: number;
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  initialDivisionId: string;
  initialCampusId: string;
  initialDepartmentId: string;
  initialProgramId: string;
  actorId: string;
  actorRole: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [roleFilter, setRoleFilter] = useState(initialRole);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [divisionFilter, setDivisionFilter] = useState(initialDivisionId);
  const [campusFilter, setCampusFilter] = useState(initialCampusId);
  const [departmentFilter, setDepartmentFilter] = useState(initialDepartmentId);
  const [programFilter, setProgramFilter] = useState(initialProgramId);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tempCred, setTempCred] = useState<{
    name: string;
    value: string;
    label: string;
  } | null>(null);
  const [editingUser, setEditingUser] = useState<EditableUserRow | null>(null);
  const [resettingUser, setResettingUser] = useState<EditableUserRow | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("STUDENT");
  const [gender, setGender] = useState("");
  const [studentId, setStudentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [divisionId, setDivisionId] = useState(divisions[0]?.id ?? "");
  const [campusId, setCampusId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [programId, setProgramId] = useState("");
  const [customPassword, setCustomPassword] = useState("");
  const [hasGlobalAccess, setHasGlobalAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const allVisibleSelected =
    initialUsers.length > 0 && initialUsers.every((u) => selectedIds.has(u.id));

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(initialUsers.map((u) => u.id)));
    }
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkStatus(targetStatus: "ACTIVE" | "SUSPENDED") {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setError(null);
    setMessage(null);
    setBulkBusy(true);
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];
    for (const id of ids) {
      if (targetStatus === "SUSPENDED" && id === actorId) {
        skipped += 1;
        continue;
      }
      try {
        const res = await fetch(`/api/v1/users/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: targetStatus }),
        });
        if (res.ok) {
          updated += 1;
        } else {
          const data = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          errors.push(data?.error?.message ?? "Failed to update user.");
        }
      } catch {
        errors.push("Network error while updating user.");
      }
    }
    setBulkBusy(false);
    setSelectedIds(new Set());
    const verb = targetStatus === "ACTIVE" ? "activated" : "deactivated";
    if (updated > 0) {
      const extra = skipped > 0 ? ` (${skipped} skipped: your own account)` : "";
      setMessage(`Successfully ${verb} ${updated} user${updated === 1 ? "" : "s"}${extra}.`);
    }
    if (errors.length > 0) {
      setError(errors[0] ?? "Some users could not be updated.");
    }
    router.refresh();
  }

  async function handleBulkDrop() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const confirmed = window.confirm(
      `Drop (archive) ${ids.length} selected user${ids.length === 1 ? "" : "s"}? Their active sessions will be revoked.`,
    );
    if (!confirmed) return;

    setError(null);
    setMessage(null);
    setBulkBusy(true);
    let dropped = 0;
    let skipped = 0;
    const errors: string[] = [];
    for (const id of ids) {
      if (id === actorId) {
        skipped += 1;
        continue;
      }
      try {
        const res = await fetch(`/api/v1/users/${id}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Bulk drop from User Management" }),
        });
        if (res.ok) {
          dropped += 1;
        } else {
          const data = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          errors.push(data?.error?.message ?? "Failed to drop user.");
        }
      } catch {
        errors.push("Network error while dropping user.");
      }
    }
    setBulkBusy(false);
    setSelectedIds(new Set());
    if (dropped > 0) {
      const extra = skipped > 0 ? ` (${skipped} skipped: your own account)` : "";
      setMessage(`Successfully dropped ${dropped} user${dropped === 1 ? "" : "s"}${extra}.`);
    }
    if (errors.length > 0) {
      setError(errors[0] ?? "Some users could not be dropped.");
    }
    router.refresh();
  }

  const formCampuses = useMemo(
    () => (divisionId ? campuses.filter((c) => c.divisionId === divisionId) : campuses),
    [campuses, divisionId],
  );
  const formDepartments = useMemo(
    () =>
      divisionId
        ? departments.filter((d) => !d.divisionId || d.divisionId === divisionId)
        : departments,
    [departments, divisionId],
  );
  const formPrograms = useMemo(() => {
    let list = programs;
    if (divisionId) list = list.filter((p) => !p.divisionId || p.divisionId === divisionId);
    if (departmentId) list = list.filter((p) => p.departmentId === departmentId);
    return list;
  }, [programs, divisionId, departmentId]);

  function applyFilters(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (roleFilter) params.set("role", roleFilter);
    if (statusFilter) params.set("status", statusFilter);
    if (divisionFilter) params.set("divisionId", divisionFilter);
    if (campusFilter) params.set("campusId", campusFilter);
    if (departmentFilter) params.set("departmentId", departmentFilter);
    if (programFilter) params.set("programId", programFilter);
    router.push(`/admin/users?${params.toString()}`);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setTempCred(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username: username || undefined,
          role,
          gender: gender || null,
          studentId: studentId || undefined,
          employeeId: employeeId || undefined,
          email: email || undefined,
          divisionId: divisionId || undefined,
          campusId: campusId || undefined,
          departmentId: departmentId || undefined,
          programId: programId || undefined,
          password: customPassword.trim() || undefined,
          mustChangePassword: !customPassword.trim(),
          hasGlobalAccess: actorRole === "SUPERADMIN" && role === "ADMIN" ? hasGlobalAccess : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create user.");
        return;
      }
      if (data.customPasswordAssigned) {
        setMessage(`Created ${data.item.fullName} with your assigned custom password.`);
      } else {
        setTempCred({
          name: data.item.fullName,
          value: data.temporaryPassword,
          label: "Temporary password (must change on first sign-in)",
        });
      }
      setFullName("");
      setUsername("");
      setGender("");
      setStudentId("");
      setEmployeeId("");
      setEmail("");
      setCustomPassword("");
      setHasGlobalAccess(false);
      setShowCreate(false);
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(id: string, decision: "APPROVE" | "REJECT") {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/users/${id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Action failed.");
      return;
    }
    setMessage(decision === "APPROVE" ? "Registration approved." : "Registration rejected.");
    router.refresh();
  }

  async function handleToggleStatus(u: EditableUserRow) {
    const nextStatus = u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const actionLabel = nextStatus === "ACTIVE" ? "activate" : "deactivate";
    if (!window.confirm(`Are you sure you want to ${actionLabel} ${u.fullName}?`)) return;

    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus, reason: `Admin ${actionLabel}d account` }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? `Could not ${actionLabel} account.`);
      return;
    }
    setMessage(nextStatus === "ACTIVE" ? `${u.fullName} activated.` : `${u.fullName} deactivated.`);
    router.refresh();
  }

  async function handleUnlock(id: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/users/${id}/unlock`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not unlock account.");
      return;
    }
    setMessage("Account unlocked and recorded in audit log.");
    router.refresh();
  }

  async function handleIssueResetCode(u: EditableUserRow) {
    const identifier = u.email ?? u.studentId;
    if (!identifier) {
      setError("User has no email or student ID to issue a reset code.");
      return;
    }
    setError(null);
    setMessage(null);
    setTempCred(null);
    const res = await fetch("/api/v1/auth/reset/issue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, expiresInMinutes: 30 }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not issue reset code.");
      return;
    }
    setTempCred({
      name: u.fullName,
      value: data.code,
      label: "One-time password reset code (expires in 30 minutes)",
    });
  }

  async function handleRevokeSessions(u: EditableUserRow) {
    if (!window.confirm(`Revoke all active sessions for ${u.fullName}?`)) return;
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/users/${u.id}/sessions/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Admin revoked sessions from user management" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not revoke sessions.");
      return;
    }
    setMessage(`Revoked ${data.revokedCount ?? 0} active session(s) for ${u.fullName}.`);
  }

  async function handleArchive(u: EditableUserRow) {
    if (
      !window.confirm(
        `Archive ${u.fullName}? Exam and audit history will be preserved, but the user can no longer sign in.`,
      )
    ) {
      return;
    }
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/users/${u.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Archived from user management" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not archive user.");
      return;
    }
    setMessage(`${u.fullName} archived.`);
    router.refresh();
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const filterQuerySuffix = [
    initialQuery ? `q=${encodeURIComponent(initialQuery)}` : "",
    initialRole ? `role=${encodeURIComponent(initialRole)}` : "",
    initialStatus ? `status=${encodeURIComponent(initialStatus)}` : "",
    initialDivisionId ? `divisionId=${encodeURIComponent(initialDivisionId)}` : "",
    initialCampusId ? `campusId=${encodeURIComponent(initialCampusId)}` : "",
    initialDepartmentId ? `departmentId=${encodeURIComponent(initialDepartmentId)}` : "",
    initialProgramId ? `programId=${encodeURIComponent(initialProgramId)}` : "",
  ]
    .filter(Boolean)
    .join("&");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Users
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {total} matching record{total === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {actorRole !== "DEPT_HEAD" ? (
            <Link
              href="/admin/users/import"
              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              <Upload className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Import CSV</span>
            </Link>
          ) : null}
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create user</span>
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Total users</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {stats.total}
            </dd>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Active</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--status-success)]">
              {stats.active}
            </dd>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--status-success-bg)] text-[var(--status-success)]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Inactive</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {stats.suspended}
            </dd>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--bg-muted)] text-[var(--text-muted)]">
            <UserX className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Locked</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--status-danger)]">
              {stats.locked}
            </dd>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div>
            <dt className="text-xs font-medium text-[var(--text-muted)]">Pending</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--status-warning)]">
              {stats.pending}
            </dd>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--status-warning-bg)] text-[var(--status-warning)]">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
      </dl>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}

      {tempCred ? (
        <div
          role="status"
          className="rounded-[8px] border border-[var(--brand-primary)]/30 bg-[var(--status-info-bg)] p-4 text-sm"
        >
          <p className="font-semibold text-[var(--text-primary)]">
            {tempCred.name} &mdash; {tempCred.label}
          </p>
          <p className="mt-1 font-mono text-base font-semibold text-[var(--brand-primary)]">
            {tempCred.value}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Copy this value now. It is not stored in plain text or shown again.
          </p>
        </div>
      ) : null}

      {showCreate ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-modal-title"
        >
          <button
            type="button"
            aria-label="Close create user dialog"
            disabled={busy}
            onClick={() => setShowCreate(false)}
            className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]"
          />
          <form
            onSubmit={handleCreate}
            className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="create-user-modal-title"
                    className="text-base font-semibold text-[var(--text-primary)]"
                  >
                    Create user
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Add a new account and assign its role and academic scope.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowCreate(false)}
                aria-label="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="grid gap-3.5 overflow-y-auto px-6 py-5 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="u-name" className="text-xs font-medium text-[var(--text-primary)]">
                  Full name <span className="text-[var(--status-danger)]">*</span>
                </label>
                <Input
                  id="u-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="u-username"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Username <span className="text-[var(--status-danger)]">*</span>
                </label>
                <Input
                  id="u-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="u-role" className="text-xs font-medium text-[var(--text-primary)]">
                  Role <span className="text-[var(--status-danger)]">*</span>
                </label>
                <select
                  id="u-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="STUDENT">Student</option>
                  <option value="INSTRUCTOR">Instructor</option>
                  {actorRole !== "DEPT_HEAD" ? (
                    <option value="DEPT_HEAD">Department Head</option>
                  ) : null}
                  {actorRole === "SUPERADMIN" ? <option value="ADMIN">Admin</option> : null}
                </select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="u-gender"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Gender (optional)
                </label>
                <select
                  id="u-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">Unspecified</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="u-div" className="text-xs font-medium text-[var(--text-primary)]">
                  Academic program <span className="text-[var(--status-danger)]">*</span>
                </label>
                <select
                  id="u-div"
                  value={divisionId}
                  onChange={(e) => {
                    setDivisionId(e.target.value);
                    setCampusId("");
                    setDepartmentId("");
                    setProgramId("");
                  }}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">Select program</option>
                  {divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.shortName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="u-campus"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Campus
                </label>
                <select
                  id="u-campus"
                  value={campusId}
                  onChange={(e) => setCampusId(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">Default for program</option>
                  {formCampuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="u-dept" className="text-xs font-medium text-[var(--text-primary)]">
                  Department
                </label>
                <select
                  id="u-dept"
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value);
                    setProgramId("");
                  }}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">None</option>
                  {formDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="u-prog" className="text-xs font-medium text-[var(--text-primary)]">
                  Study program
                </label>
                <select
                  id="u-prog"
                  value={programId}
                  onChange={(e) => setProgramId(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">None</option>
                  {formPrograms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="u-sid" className="text-xs font-medium text-[var(--text-primary)]">
                  Student ID{" "}
                  {role === "STUDENT" ? (
                    <span className="text-[var(--status-danger)]">*</span>
                  ) : null}
                </label>
                <Input
                  id="u-sid"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="u-eid" className="text-xs font-medium text-[var(--text-primary)]">
                  Staff / Employee ID{" "}
                  {role === "INSTRUCTOR" || role === "DEPT_HEAD" ? (
                    <span className="text-[var(--status-danger)]">*</span>
                  ) : null}
                </label>
                <Input
                  id="u-eid"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="u-email" className="text-xs font-medium text-[var(--text-primary)]">
                  Email (optional)
                </label>
                <Input
                  id="u-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="u-password"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Custom password (min 4 chars, optional)
                </label>
                <Input
                  id="u-password"
                  type="password"
                  minLength={4}
                  value={customPassword}
                  onChange={(e) => setCustomPassword(e.target.value)}
                  placeholder="Leave blank to auto-generate"
                />
              </div>
              {actorRole === "SUPERADMIN" && role === "ADMIN" ? (
                <div className="sm:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={hasGlobalAccess}
                      onChange={(e) => setHasGlobalAccess(e.target.checked)}
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                    Grant cross-program (Global Admin) access
                  </label>
                </div>
              ) : null}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-6 py-3.5">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Creating..." : "Create user"}</span>
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      <form
        onSubmit={applyFilters}
        className="grid gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-3.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, username, ID..."
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filter by academic program"
          value={divisionFilter}
          onChange={(e) => setDivisionFilter(e.target.value)}
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All programs</option>
          {divisions.map((d) => (
            <option key={d.id} value={d.id}>
              {d.shortName}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by campus"
          value={campusFilter}
          onChange={(e) => setCampusFilter(e.target.value)}
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All campuses</option>
          {campuses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by department"
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by study program"
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value)}
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All study programs</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All roles</option>
          <option value="STUDENT">Student</option>
          <option value="INSTRUCTOR">Instructor</option>
          <option value="DEPT_HEAD">Department Head</option>
          <option value="ADMIN">Admin</option>
          <option value="SUPERADMIN">Superadmin</option>
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING_APPROVAL">Pending approval</option>
          <option value="SUSPENDED">Inactive</option>
        </select>
        <Button type="submit" variant="secondary" className="w-full">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Apply filters</span>
        </Button>
      </form>

      {selectedIds.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--brand-primary)]/30 bg-[var(--brand-primary-soft)]/60 px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--brand-primary)] px-2 text-xs font-semibold text-white">
              {selectedIds.size}
            </span>
            <span>user{selectedIds.size === 1 ? "" : "s"} selected</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={bulkBusy}
              onClick={() => void handleBulkStatus("ACTIVE")}
            >
              <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" aria-hidden="true" />
              <span>Activate</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={bulkBusy}
              onClick={() => void handleBulkStatus("SUSPENDED")}
            >
              <UserX className="h-4 w-4 text-[var(--status-danger)]" aria-hidden="true" />
              <span>Deactivate</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={bulkBusy}
              className="border-[var(--status-danger)]/40 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
              onClick={() => void handleBulkDrop()}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Drop</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Clear</span>
            </Button>
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
        <table className="w-full min-w-[1020px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="w-10 py-3 pl-4 pr-2">
                <input
                  type="checkbox"
                  aria-label="Select all users on this page"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="h-4 w-4 cursor-pointer rounded border-[var(--border-strong)] accent-[var(--brand-primary)]"
                />
              </th>
              <th className="py-3 pl-2 pr-3">User</th>
              <th className="py-3 pr-3">Username</th>
              <th className="py-3 pr-3">ID / Email</th>
              <th className="py-3 pr-3">Role</th>
              <th className="py-3 pr-3">Program</th>
              <th className="py-3 pr-3">Campus</th>
              <th className="py-3 pr-3">Department</th>
              <th className="py-3 pr-3">Study Program</th>
              <th className="py-3 pr-3">Year / Level</th>
              <th className="py-3 pr-3">Status</th>
              <th className="sticky right-0 bg-[var(--bg-muted)] py-3 pl-2 pr-4 text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {initialUsers.map((u) => {
              const isLocked =
                u.lockedUntil !== null && new Date(u.lockedUntil).getTime() > Date.now();
              const initials = u.fullName
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0] ?? "")
                .join("")
                .toUpperCase();
              const isSelected = selectedIds.has(u.id);
              return (
                <tr
                  key={u.id}
                  className={
                    isSelected
                      ? "bg-[var(--brand-primary-soft)]/35 transition-colors hover:bg-[var(--brand-primary-soft)]/50"
                      : "transition-colors hover:bg-[var(--bg-muted)]/40"
                  }
                >
                  <td className="w-10 py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${u.fullName}`}
                      checked={isSelected}
                      onChange={() => toggleSelectOne(u.id)}
                      className="h-4 w-4 cursor-pointer rounded border-[var(--border-strong)] accent-[var(--brand-primary)]"
                    />
                  </td>
                  <td className="py-3 pl-2 pr-3 font-medium text-[var(--text-primary)]">
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="inline-flex items-center gap-2.5 hover:text-[var(--brand-primary)]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-[11px] font-semibold text-[var(--brand-primary)]">
                        {initials || "U"}
                      </span>
                      <span className="truncate">{u.fullName}</span>
                    </Link>
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-[var(--text-secondary)]">
                    {u.username ?? "—"}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {u.studentId ?? u.employeeId ?? "—"} / {u.email ?? "—"}
                  </td>
                  <td className="py-3 pr-3 text-xs font-medium text-[var(--text-primary)]">
                    {u.role}
                    {u.role === "ADMIN" && u.hasGlobalAccess ? " (Global)" : ""}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {u.role === "SUPERADMIN" ? (
                      <Badge tone="info">Global</Badge>
                    ) : u.division ? (
                      <Badge tone={u.division.code === "DEGREE" ? "info" : "neutral"}>
                        {u.division.shortName}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {u.role === "SUPERADMIN" ? "Global" : (u.campus?.name ?? "—")}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {u.role === "DEPT_HEAD" && u.headedDepartments && u.headedDepartments.length > 1
                      ? u.headedDepartments.map((d) => d.name).join(", ")
                      : u.department
                        ? u.department.name
                        : "—"}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {u.program ? u.program.code : "—"}
                  </td>
                  <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                    {u.level ? (
                      <Badge tone={u.division?.code === "DEGREE" ? "info" : "neutral"}>
                        {u.level.name}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    {isLocked ? (
                      <Badge tone="danger">Locked</Badge>
                    ) : u.status === "PENDING_APPROVAL" ? (
                      <Badge tone="warning">Pending</Badge>
                    ) : u.status === "ACTIVE" ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Badge tone="neutral">Inactive</Badge>
                    )}
                  </td>
                  <td className="sticky right-0 bg-[var(--bg-surface)] py-3 pl-2 pr-4 text-right">
                    <UserRowActionsMenu
                      user={u}
                      actorId={actorId}
                      actorRole={actorRole}
                      isLocked={isLocked}
                      onEdit={() => setEditingUser(u)}
                      onToggleStatus={() => void handleToggleStatus(u)}
                      onUnlock={() => void handleUnlock(u.id)}
                      onApprove={(decision) => void handleApprove(u.id, decision)}
                      onIssueResetCode={() => {
                        if (actorRole === "SUPERADMIN") {
                          setResettingUser(u);
                        } else {
                          void handleIssueResetCode(u);
                        }
                      }}
                      onRevokeSessions={() => void handleRevokeSessions(u)}
                      onArchive={() => void handleArchive(u)}
                    />
                  </td>
                </tr>
              );
            })}
            {initialUsers.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-8 text-center text-sm text-[var(--text-muted)]">
                  No users match the current filter.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-sm">
          <span className="text-[var(--text-secondary)]">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link
                href={`/admin/users?page=${page - 1}${filterQuerySuffix ? `&${filterQuerySuffix}` : ""}`}
                className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-strong)] px-3 hover:bg-[var(--bg-muted)]"
              >
                Previous
              </Link>
            ) : null}
            {page < totalPages ? (
              <Link
                href={`/admin/users?page=${page + 1}${filterQuerySuffix ? `&${filterQuerySuffix}` : ""}`}
                className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-strong)] px-3 hover:bg-[var(--bg-muted)]"
              >
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {editingUser ? (
        <EditUserDrawer
          user={editingUser}
          actorId={actorId}
          actorRole={actorRole}
          divisions={divisions}
          campuses={campuses}
          departments={departments}
          programs={programs}
          levels={levels}
          onClose={() => setEditingUser(null)}
          onSaved={(msg) => {
            setEditingUser(null);
            setError(null);
            setMessage(msg);
            router.refresh();
          }}
        />
      ) : null}

      {resettingUser ? (
        <ResetPasswordModal
          user={resettingUser}
          onClose={() => setResettingUser(null)}
          onSuccess={() => {
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
