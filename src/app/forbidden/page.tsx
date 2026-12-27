import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { getCurrentSession, roleHomePath } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ForbiddenPage() {
  const session = await getCurrentSession();
  const backHref = session ? roleHomePath(session.user.role) : "/login";
  const backLabel = session ? "Return to my dashboard" : "Go to sign in";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10">
      <div className="w-full max-w-md rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-[var(--text-primary)]">Access denied</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Your role does not have permission to view this page.
        </p>
        <Link
          href={backHref}
          className="mt-6 inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
        >
          {backLabel}
        </Link>
      </div>
    </main>
  );
}
