import Image from "next/image";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { COLLEGE_INFO } from "@/lib/constants";

export default function ResetPasswordPage() {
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
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">Set a new password</h1>
        <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
          Enter the one-time code issued by your administrator.
        </p>
        <ResetPasswordForm />
      </div>
    </main>
  );
}
