import { AlertTriangle } from "lucide-react";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageAuth } from "@/lib/auth/guards";
import { roleHomePath, roleLabel } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const session = await requirePageAuth({ allowPasswordChangePending: true });
  const forced = session.user.mustChangePassword;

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
        { label: "Change password" },
      ]}
    >
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Change password</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Choose a strong password that you do not use on other systems.
        </p>

        {forced ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-[8px] border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] p-3 text-sm text-[var(--status-warning)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              You must change your temporary password before accessing the rest of the portal.
            </span>
          </div>
        ) : null}

        <div className="mt-6">
          <ChangePasswordForm forced={forced} />
        </div>
      </div>
    </AppShell>
  );
}
