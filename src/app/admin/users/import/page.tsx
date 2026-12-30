import { CsvImportClient } from "@/components/admin/csv-import-client";
import { AppShell } from "@/components/layout/app-shell";
import { requirePageRole } from "@/lib/auth/guards";
import { roleLabel } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminUsersImportPage() {
  const session = await requirePageRole(["SUPERADMIN", "ADMIN"]);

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
        { label: "Administration", href: "/admin" },
        { label: "Users", href: "/admin/users" },
        { label: "CSV import" },
      ]}
    >
      <CsvImportClient />
    </AppShell>
  );
}
