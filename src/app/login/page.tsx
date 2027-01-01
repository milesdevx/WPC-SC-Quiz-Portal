import { CheckCircle2, Info, Mail, MapPin } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { StudentInfoModal } from "@/components/auth/student-info-modal";
import { isSafeRelativePath } from "@/lib/auth/safe-redirect";
import { getCurrentSession, roleHomePath } from "@/lib/auth/session";
import { isSelfRegistrationEnabled } from "@/lib/auth/settings";
import { COLLEGE_INFO } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; next?: string }>;
}) {
  const session = await getCurrentSession();
  if (session) {
    redirect(
      session.user.mustChangePassword ? "/change-password" : roleHomePath(session.user.role),
    );
  }

  const sp = await searchParams;
  const safeNext = isSafeRelativePath(sp.next);
  const isSessionEnded = sp.reason === "revoked" || sp.reason === "expired";
  const isSignedOut = sp.reason === "signed_out";
  const isLoginRequired = sp.reason === "required";

  const signInAgainHref = safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : "/login";

  if (isSessionEnded) {
    return (
      <main className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[var(--brand-primary)] px-4 py-8 sm:px-6">
        <Image
          src="/images/campus-gate.jpg"
          alt={`${COLLEGE_INFO.fullName} main gate`}
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#071f3d]/68 via-[#0b315e]/55 to-[#06182e]/78"
        />

        <section
          role="status"
          aria-labelledby="session-ended-title"
          className="relative z-10 w-full max-w-md rounded-[16px] border border-white/30 bg-[var(--bg-surface)]/95 p-7 text-center shadow-2xl backdrop-blur-md sm:p-8"
        >
          <div className="flex flex-col items-center">
            <div className="rounded-[10px] bg-white px-4 py-2 shadow-xs ring-1 ring-black/5">
              <Image
                src={COLLEGE_INFO.logoPath}
                alt={`${COLLEGE_INFO.fullName} logo`}
                width={210}
                height={48}
                priority
                className="h-11 w-auto object-contain"
              />
            </div>

            <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]/15">
              <Info className="h-6 w-6" aria-hidden="true" />
            </div>

            <h1
              id="session-ended-title"
              className="mt-4 text-xl font-semibold tracking-tight text-[var(--text-primary)]"
            >
              Your Session Has Ended
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
              Your previous login session is no longer active. This may happen if you signed out,
              your session expired, or an administrator revoked your access.
            </p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Please sign in again to continue.
            </p>

            <Link
              href={signInAgainHref}
              className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-[8px] bg-[var(--brand-primary)] px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[var(--brand-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2"
            >
              Sign In Again
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const selfRegistrationEnabled = await isSelfRegistrationEnabled();

  return (
    <main className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[var(--brand-primary)] px-4 py-8 sm:px-6">
      {/* Full-viewport uploaded campus background image */}
      <Image
        src="/images/campus-gate.jpg"
        alt={`${COLLEGE_INFO.fullName} main gate`}
        fill
        priority
        sizes="100vw"
        className="object-cover object-center"
      />

      {/* Subtle dark-blue academic overlay for readability */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#071f3d]/68 via-[#0b315e]/55 to-[#06182e]/78"
      />

      {/* Centered Login Card */}
      <section className="relative z-10 w-full max-w-md rounded-[16px] border border-white/30 bg-[var(--bg-surface)]/95 p-7 shadow-2xl backdrop-blur-md sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="rounded-[10px] bg-white px-4 py-2 shadow-xs ring-1 ring-black/5">
            <Image
              src={COLLEGE_INFO.logoPath}
              alt={`${COLLEGE_INFO.fullName} logo`}
              width={210}
              height={48}
              priority
              className="h-11 w-auto object-contain"
            />
          </div>

          <p className="mt-3 text-xs font-semibold text-[var(--text-secondary)]">
            {COLLEGE_INFO.fullName}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">({COLLEGE_INFO.fullNameAm})</p>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Welcome Back
          </h1>
          <p className="mt-1 mb-6 text-sm text-[var(--text-secondary)]">
            Sign in with your username, student ID, or email.
          </p>
        </div>

        {isSignedOut ? (
          <div
            role="status"
            className="mb-4 flex items-center gap-2.5 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-3.5 py-2.5 text-sm text-[var(--status-success)]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You have successfully signed out.</span>
          </div>
        ) : isLoginRequired ? (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-[8px] border border-[var(--brand-primary)]/20 bg-[var(--brand-primary-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
          >
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">Sign In Required</p>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                Please sign in to access this page.
              </p>
            </div>
          </div>
        ) : null}

        <LoginForm selfRegistrationEnabled={selfRegistrationEnabled} nextPath={safeNext} />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Wolkite, Central Ethiopia</span>
          </span>
          <a
            href="mailto:info@wptc.edu.et"
            className="inline-flex items-center gap-1 hover:text-[var(--brand-primary)] hover:underline"
          >
            <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>info@wptc.edu.et</span>
          </a>
        </div>
      </section>

      <StudentInfoModal />
    </main>
  );
}
