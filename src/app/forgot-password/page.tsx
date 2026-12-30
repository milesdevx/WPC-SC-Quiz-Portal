import { ArrowLeft, KeyRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { COLLEGE_INFO } from "@/lib/constants";

export default function ForgotPasswordPage() {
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

        <div className="flex items-center gap-2 text-[var(--brand-primary)]">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Reset your password</h1>
        </div>

        <p className="mt-3 text-sm text-[var(--text-secondary)]">
          This portal runs on the college LAN without external email. Ask an administrator in your
          department or ICT office to issue a one-time reset code for your account.
        </p>

        <div className="mt-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3 text-sm text-[var(--text-secondary)]">
          <p className="font-medium text-[var(--text-primary)]">Contact support</p>
          <p className="mt-1">{COLLEGE_INFO.email}</p>
          <p>{COLLEGE_INFO.email}</p>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <Link
            href="/reset-password"
            className="inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
          >
            I have a reset code
          </Link>
          <Link
            href="/login"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to sign in</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
