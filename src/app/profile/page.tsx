import {
  ArrowLeft,
  Bell,
  Building2,
  CheckCircle2,
  Globe,
  GraduationCap,
  IdCard,
  KeyRound,
  Mail,
  MapPin,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { GenderSettingForm } from "@/components/profile/gender-setting-form";
import { Badge } from "@/components/ui/badge";
import { requirePageAuth } from "@/lib/auth/guards";
import { roleHomePath, roleLabel } from "@/lib/auth/session";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

function roleBadgeTone(role: string): "danger" | "info" | "success" | "warning" | "neutral" {
  switch (role) {
    case "SUPERADMIN":
      return "danger";
    case "ADMIN":
      return "info";
    case "DEPT_HEAD":
      return "info";
    case "INSTRUCTOR":
      return "success";
    default:
      return "warning";
  }
}

export default async function ProfilePage() {
  const session = await requirePageAuth();
  const user = session.user;

  const [profileRecord, department, division, campus, program] = await Promise.all([
    db.user.findUnique({
      where: { id: user.id },
      select: { gender: true },
    }),
    user.departmentId
      ? db.department.findUnique({
          where: { id: user.departmentId },
          select: { name: true, code: true },
        })
      : Promise.resolve(null),
    user.divisionId
      ? db.academicDivision.findUnique({
          where: { id: user.divisionId },
          select: { shortName: true, name: true },
        })
      : Promise.resolve(null),
    user.campusId
      ? db.campus.findUnique({
          where: { id: user.campusId },
          select: { name: true, code: true },
        })
      : Promise.resolve(null),
    user.programId
      ? db.program.findUnique({
          where: { id: user.programId },
          select: { name: true, code: true },
        })
      : Promise.resolve(null),
  ]);

  const initials =
    user.fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("")
      .toUpperCase() || "U";

  const isGlobal = user.role === "SUPERADMIN" || (user.role === "ADMIN" && user.hasGlobalAccess);
  const idLabel = user.role === "STUDENT" ? "Student ID" : "Employee ID";
  const idValue =
    user.role === "STUDENT"
      ? (user.studentId ?? "Not assigned")
      : (user.employeeId ?? user.studentId ?? "Not assigned");

  const details = [
    {
      label: "Username",
      value: user.username ?? "Not set",
      icon: UserIcon,
      mono: Boolean(user.username),
    },
    {
      label: idLabel,
      value: idValue,
      icon: IdCard,
      mono: idValue !== "Not assigned",
    },
    {
      label: "Email address",
      value: user.email ?? "Not set",
      icon: Mail,
      mono: false,
    },
    {
      label: "Program",
      value: isGlobal ? "Global (All Programs)" : (division?.shortName ?? "Not assigned"),
      icon: GraduationCap,
      mono: false,
    },
    {
      label: "Campus",
      value: isGlobal ? "All Campuses" : (campus?.name ?? "Not assigned"),
      icon: MapPin,
      mono: false,
    },
    {
      label: "Department",
      value: department
        ? `${department.name} (${department.code})`
        : isGlobal
          ? "Institution-wide"
          : "Not assigned",
      icon: Building2,
      mono: false,
    },
    ...(program
      ? [
          {
            label: "Study Program",
            value: `${program.name} (${program.code})`,
            icon: GraduationCap,
            mono: false,
          },
        ]
      : []),
    {
      label: "Gender",
      value:
        profileRecord?.gender === "MALE"
          ? "Male"
          : profileRecord?.gender === "FEMALE"
            ? "Female"
            : "Unspecified",
      icon: UserIcon,
      mono: false,
    },
    {
      label: "Language preference",
      value: user.preferredLocale === "am" ? "Amharic" : "English",
      icon: Globe,
      mono: false,
    },
  ];

  return (
    <AppShell
      user={{
        id: user.id,
        fullName: user.fullName,
        role: user.role,
        roleLabel: roleLabel(user.role),
        email: user.email,
        studentId: user.studentId,
      }}
      breadcrumbs={[{ label: "Dashboard", href: roleHomePath(user.role) }, { label: "Profile" }]}
      rightBlock={
        <div className="space-y-4">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Account security</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Keep your account secure by updating your password regularly.
            </p>
            <div className="mt-3 flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[var(--status-success)]"
                  aria-hidden="true"
                />
                Account status
              </span>
              <Badge tone={user.status === "ACTIVE" ? "success" : "neutral"}>{user.status}</Badge>
            </div>
            <Link
              href="/change-password"
              className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--brand-primary)] px-3 text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-95"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              Change password
            </Link>
          </div>

          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Quick links</h2>
            <div className="mt-3 space-y-2">
              <Link
                href={roleHomePath(user.role)}
                className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]/50"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowLeft className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                  Back to Dashboard
                </span>
              </Link>
              <Link
                href="/notifications"
                className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]/50"
              >
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                  Notifications
                </span>
                <span className="text-xs text-[var(--text-muted)]">View →</span>
              </Link>
            </div>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Profile Hero Card */}
        <section className="overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs">
          <div className="h-2 w-full bg-[var(--brand-primary)]" />
          <div className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-xl font-bold text-[var(--brand-primary)] ring-4 ring-[var(--brand-primary-soft)]/50">
                {initials}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                    {user.fullName}
                  </h1>
                  <Badge tone={roleBadgeTone(user.role)}>{roleLabel(user.role)}</Badge>
                </div>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  {user.username ? (
                    <span className="font-mono text-xs">{user.username}</span>
                  ) : null}
                  {user.username && user.email ? " • " : null}
                  {user.email ?? ""}
                  {!user.username && !user.email ? COLLEGE_INFO.appName : null}
                </p>
              </div>
            </div>

            <Badge
              tone={user.status === "ACTIVE" ? "success" : "neutral"}
              icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {user.status}
            </Badge>
          </div>
        </section>

        {/* Account Information Grid */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Account &amp; academic details
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Your registered identity and institutional placement in {COLLEGE_INFO.appName}.
            </p>
          </div>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {details.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-start gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 px-4 py-3.5"
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-xs">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      {item.label}
                    </dt>
                    <dd
                      className={
                        item.mono
                          ? "mt-0.5 truncate font-mono text-sm font-medium text-[var(--text-primary)]"
                          : "mt-0.5 truncate text-sm font-medium text-[var(--text-primary)]"
                      }
                    >
                      {item.value}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </section>

        <GenderSettingForm initialGender={profileRecord?.gender ?? null} role={user.role} />
      </div>
    </AppShell>
  );
}
