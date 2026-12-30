import { AppShell } from "@/components/layout/app-shell";
import { SystemHealthPanel } from "@/components/super/system-health-panel";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";
import { getDetailedSystemHealth } from "@/lib/system-health";

export const dynamic = "force-dynamic";

export default async function SuperHealthPage() {
  const session = await requirePageRole(["SUPERADMIN"]);
  const health = await getDetailedSystemHealth();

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
      breadcrumbs={[{ label: "Superadmin" }, { label: "System health" }]}
    >
      <SystemHealthPanel initialData={health} />
    </AppShell>
  );
}
