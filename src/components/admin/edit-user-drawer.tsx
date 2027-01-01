"use client";

import { AlertCircle, X } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface EditableUserRow {
  id: string;
  role: string;
  username: string | null;
  studentId: string | null;
  employeeId: string | null;
  email: string | null;
  fullName: string;
  gender: string | null;
  status: string;
  hasGlobalAccess: boolean;
  lockedUntil: string | null;
  division: { id: string; code: string; shortName: string } | null;
  campus: { id: string; code: string; name: string } | null;
  department: { id: string; code: string; name: string } | null;
  headedDepartments?: { id: string; code: string; name: string }[];
  program: { id: string; code: string; name: string } | null;
  level: { id: string; name: string } | null;
}

export interface DrawerDivisionOption {
  id: string;
  code: string;
  shortName: string;
  name: string;
}

export interface DrawerCampusOption {
  id: string;
  divisionId: string;
  code: string;
  name: string;
}

export interface DrawerDeptOption {
  id: string;
  divisionId: string | null;
  code: string;
  name: string;
}

export interface DrawerProgramOption {
  id: string;
  divisionId: string | null;
  departmentId: string;
  code: string;
  name: string;
}

export interface DrawerLevelOption {
  id: string;
  programId: string;
  name: string;
}

export function EditUserDrawer({
  user,
  actorId,
  actorRole,
  divisions,
  campuses,
  departments,
  programs,
  levels,
  onClose,
  onSaved,
}: {
  user: EditableUserRow;
  actorId: string;
  actorRole: string;
  divisions: DrawerDivisionOption[];
  campuses: DrawerCampusOption[];
  departments: DrawerDeptOption[];
  programs: DrawerProgramOption[];
  levels: DrawerLevelOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [username, setUsername] = useState(user.username ?? "");
  const [gender, setGender] = useState(user.gender ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [studentId, setStudentId] = useState(user.studentId ?? "");
  const [employeeId, setEmployeeId] = useState(user.employeeId ?? "");
  const [role, setRole] = useState(user.role);
  const [status, setStatus] = useState(user.status);
  const [divisionId, setDivisionId] = useState(user.division?.id ?? "");
  const [campusId, setCampusId] = useState(user.campus?.id ?? "");
  const [departmentId, setDepartmentId] = useState(user.department?.id ?? "");
  const [headedDeptIds, setHeadedDeptIds] = useState<string[]>(() => {
    const ids = new Set<string>();
    if (user.department?.id) ids.add(user.department.id);
    if (user.headedDepartments) {
      for (const d of user.headedDepartments) ids.add(d.id);
    }
    return Array.from(ids);
  });
  const [programId, setProgramId] = useState(user.program?.id ?? "");
  const [levelId, setLevelId] = useState(user.level?.id ?? "");
  const [hasGlobalAccess, setHasGlobalAccess] = useState(user.hasGlobalAccess);
  const [newPassword, setNewPassword] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isSelf = user.id === actorId;

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const filteredCampuses = useMemo(
    () => (divisionId ? campuses.filter((c) => c.divisionId === divisionId) : campuses),
    [campuses, divisionId],
  );
  const filteredDepartments = useMemo(
    () =>
      divisionId
        ? departments.filter((d) => !d.divisionId || d.divisionId === divisionId)
        : departments,
    [departments, divisionId],
  );
  const filteredPrograms = useMemo(() => {
    let list = programs;
    if (divisionId) list = list.filter((p) => !p.divisionId || p.divisionId === divisionId);
    if (departmentId) list = list.filter((p) => p.departmentId === departmentId);
    return list;
  }, [programs, divisionId, departmentId]);
  const filteredLevels = useMemo(
    () => (programId ? levels.filter((l) => l.programId === programId) : []),
    [levels, programId],
  );

  function toggleHeadedDept(id: string) {
    setHeadedDeptIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (role === "DEPT_HEAD" && (!divisionId || headedDeptIds.length === 0)) {
      setError("Department Heads must have both a program and at least one department assigned.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/v1/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim() || null,
          gender: gender || null,
          email: email.trim() || null,
          studentId: studentId.trim() || null,
          employeeId: employeeId.trim() || null,
          ...(isSelf ? {} : { role }),
          status,
          divisionId: divisionId || null,
          campusId: campusId || null,
          departmentId: role === "DEPT_HEAD" ? (headedDeptIds[0] ?? null) : departmentId || null,
          ...(role === "DEPT_HEAD" ? { headedDepartmentIds: headedDeptIds } : {}),
          programId: programId || null,
          levelId: levelId || null,
          ...(actorRole === "SUPERADMIN" && role === "ADMIN" && !isSelf ? { hasGlobalAccess } : {}),
          ...(actorRole === "SUPERADMIN" && newPassword.trim()
            ? { newPassword: newPassword.trim(), mustChangePassword: false }
            : {}),
          reason: reason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not update user.");
        return;
      }
      onSaved(`Updated ${data.item.fullName}.`);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-user-drawer-title"
    >
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Close edit drawer"
        onClick={onClose}
      />
      <aside className="flex h-full w-full max-w-lg flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2
              id="edit-user-drawer-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Edit user
            </h2>
            <p className="text-xs text-[var(--text-muted)]">{user.fullName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="edit-fullname"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Full name
                </label>
                <Input
                  id="edit-fullname"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-username"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Username
                </label>
                <Input
                  id="edit-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-email"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Email
                </label>
                <Input
                  id="edit-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-sid"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Student ID
                </label>
                <Input
                  id="edit-sid"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-eid"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Staff / Employee ID
                </label>
                <Input
                  id="edit-eid"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-role"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Role
                </label>
                <select
                  id="edit-role"
                  value={role}
                  disabled={isSelf}
                  onChange={(e) => setRole(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm disabled:opacity-60"
                >
                  <option value="STUDENT">Student</option>
                  <option value="INSTRUCTOR">Instructor</option>
                  <option value="DEPT_HEAD">Department Head</option>
                  {actorRole === "SUPERADMIN" ? <option value="ADMIN">Admin</option> : null}
                  {actorRole === "SUPERADMIN" ? (
                    <option value="SUPERADMIN">Superadmin</option>
                  ) : null}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="edit-status"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Account status
                </label>
                <select
                  id="edit-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Inactive / Suspended</option>
                  <option value="PENDING_APPROVAL">Pending approval</option>
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="edit-gender"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Gender (optional)
                </label>
                <select
                  id="edit-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="">Unspecified</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                </select>
                {role === "INSTRUCTOR" ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Used to display the exam companion name: Male → ፈታኝ, Female → ፈቷኛ, Unspecified →
                    WPTC AI.
                  </p>
                ) : null}
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Academic assignment
              </p>

              {role === "SUPERADMIN" ? (
                <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3 text-xs text-[var(--text-secondary)]">
                  SUPERADMIN accounts have global access across both Diploma and Degree divisions.
                  No academic assignment is required.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="edit-division"
                      className="text-xs font-medium text-[var(--text-primary)]"
                    >
                      Academic program
                    </label>
                    <select
                      id="edit-division"
                      value={divisionId}
                      onChange={(e) => {
                        setDivisionId(e.target.value);
                        setCampusId("");
                        setDepartmentId("");
                        setHeadedDeptIds([]);
                        setProgramId("");
                        setLevelId("");
                      }}
                      className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                    >
                      <option value="">None</option>
                      {divisions.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.shortName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="edit-campus"
                      className="text-xs font-medium text-[var(--text-primary)]"
                    >
                      Campus
                    </label>
                    <select
                      id="edit-campus"
                      value={campusId}
                      onChange={(e) => setCampusId(e.target.value)}
                      className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                    >
                      <option value="">Default for program</option>
                      {filteredCampuses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {role === "DEPT_HEAD" ? (
                    <div className="space-y-1.5 sm:col-span-2">
                      <span className="block text-xs font-medium text-[var(--text-primary)]">
                        Assigned departments * (select one or more)
                      </span>
                      {filteredDepartments.length === 0 ? (
                        <p className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-2.5 text-xs text-[var(--text-muted)]">
                          No departments in the selected program yet.
                        </p>
                      ) : (
                        <div className="max-h-40 space-y-1 overflow-y-auto rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2">
                          {filteredDepartments.map((d) => (
                            <label
                              key={d.id}
                              className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-xs hover:bg-[var(--bg-muted)]"
                            >
                              <input
                                type="checkbox"
                                checked={headedDeptIds.includes(d.id)}
                                onChange={() => toggleHeadedDept(d.id)}
                                className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
                              />
                              <span className="font-medium text-[var(--text-primary)]">
                                {d.name}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {headedDeptIds.length} department{headedDeptIds.length === 1 ? "" : "s"}{" "}
                        selected.
                      </p>
                    </div>
                  ) : role === "INSTRUCTOR" || role === "STUDENT" ? (
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="edit-dept"
                        className="text-xs font-medium text-[var(--text-primary)]"
                      >
                        Department
                      </label>
                      <select
                        id="edit-dept"
                        value={departmentId}
                        onChange={(e) => {
                          setDepartmentId(e.target.value);
                          setProgramId("");
                          setLevelId("");
                        }}
                        className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                      >
                        <option value="">None</option>
                        {filteredDepartments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  {role === "STUDENT" ? (
                    <>
                      <div className="space-y-1">
                        <label
                          htmlFor="edit-prog"
                          className="text-xs font-medium text-[var(--text-primary)]"
                        >
                          Program
                        </label>
                        <select
                          id="edit-prog"
                          value={programId}
                          onChange={(e) => {
                            setProgramId(e.target.value);
                            setLevelId("");
                          }}
                          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
                        >
                          <option value="">None</option>
                          {filteredPrograms.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.code})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="edit-level"
                          className="text-xs font-medium text-[var(--text-primary)]"
                        >
                          Academic year / level
                        </label>
                        <select
                          id="edit-level"
                          value={levelId}
                          disabled={filteredLevels.length === 0}
                          onChange={(e) => setLevelId(e.target.value)}
                          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm disabled:opacity-60"
                        >
                          <option value="">None</option>
                          {filteredLevels.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {actorRole === "SUPERADMIN" && role === "ADMIN" && !isSelf ? (
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={hasGlobalAccess}
                    onChange={(e) => setHasGlobalAccess(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                  Grant cross-program (Global Admin) access
                </label>
              ) : null}
            </div>

            {actorRole === "SUPERADMIN" ? (
              <div className="space-y-1 border-t border-[var(--border-subtle)] pt-4">
                <label
                  htmlFor="edit-new-password"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Assign custom password (SUPERADMIN, min 4 chars)
                </label>
                <Input
                  id="edit-new-password"
                  type="password"
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Leave blank to keep current password"
                />
                <p className="text-[11px] text-[var(--text-muted)]">
                  Setting a new password unlocks the account and revokes its active sessions.
                </p>
              </div>
            ) : null}

            <div className="space-y-1 border-t border-[var(--border-subtle)] pt-4">
              <label
                htmlFor="edit-reason"
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Audit reason (optional)
              </label>
              <Input
                id="edit-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Assigned department for 2026 Semester 1"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-6 py-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </aside>
    </div>
  );
}
