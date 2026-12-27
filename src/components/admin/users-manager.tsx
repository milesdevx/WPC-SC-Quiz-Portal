"use client";

import {
  AlertCircle,
  CheckCircle2,
  LockOpen,
  Plus,
  Search,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface UserRow {
  id: string;
  role: string;
  studentId: string | null;
  email: string | null;
  fullName: string;
  status: string;
  lockedUntil: string | null;
  department: { code: string; name: string } | null;
}

interface DeptOption {
  id: string;
  code: string;
  name: string;
}

export function UsersManager({
  initialUsers,
  departments,
  total,
  page,
  pageSize,
  initialQuery,
  initialRole,
  initialStatus,
  actorRole,
}: {
  initialUsers: UserRow[];
  departments: DeptOption[];
  total: number;
  page: number;
  pageSize: number;
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  actorRole: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [roleFilter, setRoleFilter] = useState(initialRole);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tempCred, setTempCred] = useState<{ name: string; password: string } | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("STUDENT");
  const [studentId, setStudentId] = useState("");
  const [email, setEmail] = useState("");
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  function applyFilters(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (roleFilter) params.set("role", roleFilter);
    if (statusFilter) params.set("status", statusFilter);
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
          role,
          studentId: studentId || undefined,
          email: email || undefined,
          departmentId: departmentId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create user.");
        return;
      }
      setTempCred({ name: data.item.fullName, password: data.temporaryPassword });
      setFullName("");
      setStudentId("");
      setEmail("");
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

  async function handleArchive(id: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/v1/users/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error?.message ?? "Could not archive user.");
      return;
    }
    setMessage("User archived.");
    router.refresh();
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Users</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {total} active record{total === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/users/import"
            className="inline-flex h-10 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            Import CSV
          </Link>
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{showCreate ? "Close form" : "Add user"}</span>
          </Button>
        </div>
      </div>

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
            Created {tempCred.name} (must change password on first sign-in)
          </p>
          <p className="mt-1 font-mono text-base font-semibold text-[var(--brand-primary)]">
            {tempCred.password}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Copy this temporary password now. It is not shown again.
          </p>
        </div>
      ) : null}

      {showCreate ? (
        <form
          onSubmit={handleCreate}
          className="grid gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div className="space-y-1">
            <label htmlFor="u-name" className="text-xs font-medium text-[var(--text-primary)]">
              Full name
            </label>
            <Input
              id="u-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="u-role" className="text-xs font-medium text-[var(--text-primary)]">
              Role
            </label>
            <select
              id="u-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="STUDENT">Student</option>
              <option value="INSTRUCTOR">Instructor</option>
              <option value="DEPT_HEAD">Department Head</option>
              {actorRole === "SUPERADMIN" ? <option value="ADMIN">Admin</option> : null}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="u-dept" className="text-xs font-medium text-[var(--text-primary)]">
              Department
            </label>
            <select
              id="u-dept"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="">None</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="u-sid" className="text-xs font-medium text-[var(--text-primary)]">
              Student ID
            </label>
            <Input id="u-sid" value={studentId} onChange={(e) => setStudentId(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label htmlFor="u-email" className="text-xs font-medium text-[var(--text-primary)]">
              Email
            </label>
            <Input
              id="u-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Creating..." : "Create user"}
            </Button>
          </div>
        </form>
      ) : null}

      <form onSubmit={applyFilters} className="flex flex-wrap gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, email, or student ID"
          className="max-w-xs"
        />
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All roles</option>
          <option value="STUDENT">Student</option>
          <option value="INSTRUCTOR">Instructor</option>
          <option value="DEPT_HEAD">Department Head</option>
          <option value="ADMIN">Admin</option>
          <option value="SUPERADMIN">Superadmin</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING_APPROVAL">Pending approval</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <Button type="submit" variant="secondary">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Filter</span>
        </Button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <th className="py-2 pr-4">Name</th>
              <th className="py-2 pr-4">ID / Email</th>
              <th className="py-2 pr-4">Role</th>
              <th className="py-2 pr-4">Department</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {initialUsers.map((u) => {
              const isLocked =
                u.lockedUntil !== null && new Date(u.lockedUntil).getTime() > Date.now();
              return (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                    {u.fullName}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                    {u.studentId ?? "—"} / {u.email ?? "—"}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">{u.role}</td>
                  <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                    {u.department ? `${u.department.code}` : "—"}
                  </td>
                  <td className="py-2.5 pr-4">
                    {isLocked ? (
                      <Badge tone="danger">Locked</Badge>
                    ) : u.status === "PENDING_APPROVAL" ? (
                      <Badge tone="warning">Pending</Badge>
                    ) : u.status === "ACTIVE" ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Badge tone="neutral">{u.status}</Badge>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {u.status === "PENDING_APPROVAL" ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleApprove(u.id, "APPROVE")}
                          >
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Approve</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleApprove(u.id, "REJECT")}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </>
                      ) : null}
                      {isLocked ? (
                        <Button size="sm" variant="secondary" onClick={() => handleUnlock(u.id)}>
                          <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Unlock</span>
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Archive ${u.fullName}`}
                        onClick={() => handleArchive(u.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {initialUsers.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-sm text-[var(--text-muted)]">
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
                href={`/admin/users?page=${page - 1}&q=${encodeURIComponent(initialQuery)}&role=${initialRole}&status=${initialStatus}`}
                className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-strong)] px-3 hover:bg-[var(--bg-muted)]"
              >
                Previous
              </Link>
            ) : null}
            {page < totalPages ? (
              <Link
                href={`/admin/users?page=${page + 1}&q=${encodeURIComponent(initialQuery)}&role=${initialRole}&status=${initialStatus}`}
                className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-strong)] px-3 hover:bg-[var(--bg-muted)]"
              >
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
