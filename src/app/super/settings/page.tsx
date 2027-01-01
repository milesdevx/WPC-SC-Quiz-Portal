import {
  Activity,
  Building2,
  ClipboardList,
  Clock,
  Globe,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { AccessRegistrationPanel } from "@/components/super/access-registration-panel";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import {
  getActiveProgramsForSettings,
  getAllowedRegistrationProgramIds,
  isSelfRegistrationEnabled,
} from "@/lib/auth/settings";
import { COLLEGE_INFO } from "@/lib/constants";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function SuperSettingsPage() {
  const session = await requirePageRole(["SUPERADMIN"]);
  const [
    selfRegistrationEnabled,
    allowedProgramIds,
    activePrograms,
    userCount,
    deptCount,
    auditCount,
  ] = await Promise.all([
    isSelfRegistrationEnabled(),
    getAllowedRegistrationProgramIds(),
    getActiveProgramsForSettings(),
    db.user.count({ where: { archivedAt: null } }),
    db.department.count({ where: { archivedAt: null } }),
    db.auditLog.count(),
  ]);

  const stats = [
    {
      label: "Active users",
      value: userCount,
      icon: Users,
      accent: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
    },
    {
      label: "Departments",
      value: deptCount,
      icon: Building2,
      accent: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    },
    {
      label: "Audit events",
      value: auditCount,
      icon: ScrollText,
      accent: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    },
  ];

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
      breadcrumbs={[{ label: "Superadmin" }, { label: "Settings" }]}
      rightBlock={
        <div className="space-y-4">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Quick links</h2>
            <div className="mt-3 space-y-2">
              <Link
                href="/super/audit"
                className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]/50"
              >
                <span className="inline-flex items-center gap-2">
                  <ClipboardList
                    className="h-4 w-4 text-[var(--brand-primary)]"
                    aria-hidden="true"
                  />
                  Audit Log
                </span>
                <span className="text-xs text-[var(--text-muted)]">View →</span>
              </Link>
              <Link
                href="/super/health"
                className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/50 px-3 py-2 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--brand-primary)]/40 hover:bg-[var(--brand-primary-soft)]/50"
              >
                <span className="inline-flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--status-success)]" aria-hidden="true" />
                  System Health
                </span>
                <span className="text-xs text-[var(--text-muted)]">View →</span>
              </Link>
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Portal defaults</h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  Portal
                </dt>
                <dd className="font-medium text-[var(--text-primary)]">{COLLEGE_INFO.appName}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Timezone
                </dt>
                <dd className="font-mono font-medium text-[var(--text-primary)]">
                  {COLLEGE_INFO.timezone}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Audit trail
                </dt>
                <dd>
                  <Badge tone="success">Active</Badge>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Header Card */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <Settings className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                    System settings
                  </h1>
                  <Badge tone="info">SUPERADMIN only</Badge>
                </div>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Controls visible only to the SUPERADMIN role. All changes are recorded in the
                  audit log.
                </p>
              </div>
            </div>
          </div>

          {/* KPI Summary Strip */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {stats.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-3.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3.5"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] ${item.accent}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[var(--text-muted)]">{item.label}</p>
                    <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {item.value.toLocaleString()}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Access & Registration Control */}
        <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Access &amp; Registration
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Manage student registration access and the academic programs available for
              registration.
            </p>
          </div>
          <AccessRegistrationPanel
            initialSelfRegistrationEnabled={selfRegistrationEnabled}
            initialPrograms={activePrograms}
            initialAllowedProgramIds={allowedProgramIds}
          />
        </section>
      </div>
    </AppShell>
  );
}
