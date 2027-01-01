import { ShieldOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { RegisterForm } from "@/components/auth/register-form";
import { getAvailableRegistrationPrograms, isSelfRegistrationEnabled } from "@/lib/auth/settings";
import { COLLEGE_INFO } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const enabled = await isSelfRegistrationEnabled();

  if (!enabled) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10">
        <div className="w-full max-w-md rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <Image
            src={COLLEGE_INFO.logoPath}
            alt={`${COLLEGE_INFO.fullName} logo`}
            width={170}
            height={40}
            className="mb-6 h-10 w-auto object-contain"
          />
          <div className="flex items-center gap-2 text-[var(--status-warning)]">
            <ShieldOff className="h-5 w-5" aria-hidden="true" />
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              Registration is closed
            </h1>
          </div>
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            Self-registration is currently turned off by the system administrator. Contact your
            department office to get an account.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
          >
            Back to sign in
          </Link>
        </div>
      </main>
    );
  }

  const programs = await getAvailableRegistrationPrograms();

  if (programs.length === 0) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10">
        <div className="w-full max-w-md rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <Image
            src={COLLEGE_INFO.logoPath}
            alt={`${COLLEGE_INFO.fullName} logo`}
            width={170}
            height={40}
            className="mb-6 h-10 w-auto object-contain"
          />
          <div className="flex items-center gap-2 text-[var(--status-warning)]">
            <ShieldOff className="h-5 w-5" aria-hidden="true" />
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              Registration unavailable
            </h1>
          </div>
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            No active programs are available. Please configure programs in Academic Management.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
          >
            Back to sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-10">
      <div className="w-full max-w-md rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <Image
          src={COLLEGE_INFO.logoPath}
          alt={`${COLLEGE_INFO.fullName} logo`}
          width={170}
          height={40}
          className="mb-6 h-10 w-auto object-contain"
        />
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Student registration</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Accounts require administrator approval before you can sign in.
        </p>
        <RegisterForm programs={programs} />
      </div>
    </main>
  );
}
