import Image from "next/image";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentSession, roleHomePath } from "@/lib/auth/session";
import { isSelfRegistrationEnabled } from "@/lib/auth/settings";
import { COLLEGE_INFO } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getCurrentSession();
  if (session) {
    redirect(
      session.user.mustChangePassword ? "/change-password" : roleHomePath(session.user.role),
    );
  }

  const selfRegistrationEnabled = await isSelfRegistrationEnabled();

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      {/* Left branding panel */}
      <section className="hidden flex-col justify-between bg-[var(--brand-primary)] p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="rounded-[8px] bg-white px-3 py-2">
            <Image
              src={COLLEGE_INFO.logoPath}
              alt={`${COLLEGE_INFO.fullName} logo`}
              width={200}
              height={46}
              priority
              className="h-10 w-auto object-contain"
            />
          </div>
        </div>

        <div className="max-w-md space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight">{COLLEGE_INFO.appName}</h1>
          <p className="text-base text-white/85">
            Official assessment portal for {COLLEGE_INFO.fullName} ({COLLEGE_INFO.fullNameAm}).
          </p>
          <p className="text-sm text-white/75">
            Sign in with your student ID or college email to access assigned quizzes, schedules, and
            released results.
          </p>
        </div>

        <div className="space-y-1 text-xs text-white/75">
          <p>{COLLEGE_INFO.location}</p>
          <p>
            {COLLEGE_INFO.phone} &middot; {COLLEGE_INFO.email}
          </p>
        </div>
      </section>

      {/* Right form panel */}
      <section className="flex flex-col items-center justify-center bg-[var(--bg-page)] px-4 py-10 sm:px-8">
        <div className="w-full max-w-md rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <div className="mb-6 flex flex-col items-start gap-3 lg:hidden">
            <Image
              src={COLLEGE_INFO.logoPath}
              alt={`${COLLEGE_INFO.fullName} logo`}
              width={180}
              height={42}
              priority
              className="h-10 w-auto object-contain"
            />
          </div>

          <h2 className="text-2xl font-semibold text-[var(--text-primary)]">Sign in</h2>
          <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
            Use your WPC-SC student ID or email address.
          </p>

          <LoginForm selfRegistrationEnabled={selfRegistrationEnabled} />
        </div>
      </section>
    </main>
  );
}
