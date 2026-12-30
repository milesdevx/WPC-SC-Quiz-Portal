import { Mail, MapPin } from "lucide-react";
import Image from "next/image";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { StudentInfoModal } from "@/components/auth/student-info-modal";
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

        <LoginForm selfRegistrationEnabled={selfRegistrationEnabled} />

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
