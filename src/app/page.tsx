import Image from "next/image";
import Link from "next/link";
import { COLLEGE_INFO, INITIAL_DEPARTMENTS } from "@/lib/constants";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
      <section className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs sm:p-10">
        <div className="flex flex-col gap-6 border-b border-[var(--border-subtle)] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Image
              src={COLLEGE_INFO.logoPath}
              alt={`${COLLEGE_INFO.fullName} logo`}
              width={220}
              height={52}
              priority
              className="h-12 w-auto object-contain"
            />
          </div>
          <span className="inline-flex w-fit items-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--brand-primary-soft)] px-3 py-1 text-sm font-medium text-[var(--brand-primary)]">
            Phase 1 Foundation Ready
          </span>
        </div>

        <div className="mt-6 space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {COLLEGE_INFO.appName}
          </h1>
          <p className="max-w-2xl text-base text-[var(--text-secondary)]">
            Calm, fast, LAN-ready exam and assessment system for {COLLEGE_INFO.fullName} (
            {COLLEGE_INFO.fullNameAm}).
          </p>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {INITIAL_DEPARTMENTS.map((dept) => (
            <div
              key={dept.code}
              className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]"
            >
              <div className="h-1.5 w-full" style={{ backgroundColor: dept.colorHex }} />
              <div className="p-3">
                <p className="text-sm font-semibold text-[var(--text-primary)]">{dept.name}</p>
                <p className="text-xs text-[var(--text-muted)]">{dept.code}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6 text-sm text-[var(--text-secondary)]">
          <div>
            {COLLEGE_INFO.location} &middot; {COLLEGE_INFO.phone} &middot; {COLLEGE_INFO.email}
          </div>
          <Link
            href="/api/v1/health"
            className="font-medium text-[var(--brand-primary)] underline-offset-4 hover:underline"
          >
            System Health API
          </Link>
        </div>
      </section>
    </main>
  );
}
