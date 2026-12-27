"use client";

import {
  Bell,
  BookOpen,
  CalendarDays,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  ShieldCheck,
  Sun,
  UserCircle,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import type { Role } from "@/generated/prisma/client";
import { formatEthiopianDate } from "@/lib/calendar-ethiopian";
import { COLLEGE_INFO } from "@/lib/constants";
import { clearAllOfflineExamData } from "@/lib/exam-offline-queue";
import { type Locale, translate } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";
import { type BreadcrumbItem, Breadcrumbs } from "./breadcrumbs";

export interface ShellUser {
  id: string;
  fullName: string;
  role: Role;
  roleLabel: string;
  email: string | null;
  studentId: string | null;
}

interface NavLinkItem {
  label: string;
  href: string;
  icon: "dashboard" | "settings" | "audit" | "profile" | "password" | "notifications" | "courses";
}

function getRoleNav(role: Role): NavLinkItem[] {
  const common: NavLinkItem[] = [
    { label: "Profile", href: "/profile", icon: "profile" },
    { label: "Change password", href: "/change-password", icon: "password" },
    { label: "Notifications", href: "/notifications", icon: "notifications" },
  ];

  switch (role) {
    case "SUPERADMIN":
      return [
        { label: "Settings", href: "/super/settings", icon: "settings" },
        { label: "Audit log", href: "/super/audit", icon: "audit" },
        { label: "Users", href: "/admin/users", icon: "profile" },
        { label: "CSV import", href: "/admin/users/import", icon: "courses" },
        { label: "Departments", href: "/admin/departments", icon: "dashboard" },
        { label: "Programs", href: "/admin/programs", icon: "courses" },
        { label: "Courses", href: "/admin/courses", icon: "courses" },
        { label: "Sections", href: "/admin/sections", icon: "courses" },
        { label: "Terms", href: "/admin/terms", icon: "dashboard" },
        ...common,
      ];
    case "ADMIN":
      return [
        { label: "Admin dashboard", href: "/admin", icon: "dashboard" },
        { label: "Users", href: "/admin/users", icon: "profile" },
        { label: "CSV import", href: "/admin/users/import", icon: "courses" },
        { label: "Departments", href: "/admin/departments", icon: "dashboard" },
        { label: "Programs", href: "/admin/programs", icon: "courses" },
        { label: "Courses", href: "/admin/courses", icon: "courses" },
        { label: "Sections", href: "/admin/sections", icon: "courses" },
        { label: "Terms", href: "/admin/terms", icon: "dashboard" },
        ...common,
      ];
    case "DEPT_HEAD":
      return [
        { label: "Department dashboard", href: "/head", icon: "dashboard" },
        { label: "Approvals", href: "/head/approvals", icon: "audit" },
        { label: "Reports", href: "/head/reports", icon: "audit" },
        { label: "Courses", href: "/admin/courses", icon: "courses" },
        { label: "Sections", href: "/admin/sections", icon: "courses" },
        { label: "Question bank", href: "/teach/questions", icon: "courses" },
        ...common,
      ];
    case "INSTRUCTOR":
      return [
        { label: "Instructor dashboard", href: "/teach", icon: "dashboard" },
        { label: "Question bank", href: "/teach/questions", icon: "courses" },
        { label: "New quiz", href: "/teach/quizzes/new", icon: "dashboard" },
        ...common,
      ];
    case "STUDENT":
      return [
        { label: "My dashboard", href: "/student", icon: "dashboard" },
        { label: "My quizzes", href: "/student/quizzes", icon: "courses" },
        { label: "My results", href: "/student/results", icon: "audit" },
        ...common,
      ];
  }
}

function NavIcon({ name }: { name: NavLinkItem["icon"] }) {
  const cls = "h-4 w-4 shrink-0";
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={cls} aria-hidden="true" />;
    case "settings":
      return <Settings className={cls} aria-hidden="true" />;
    case "audit":
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case "profile":
      return <UserCircle className={cls} aria-hidden="true" />;
    case "password":
      return <KeyRound className={cls} aria-hidden="true" />;
    case "notifications":
      return <Bell className={cls} aria-hidden="true" />;
    case "courses":
      return <BookOpen className={cls} aria-hidden="true" />;
  }
}

export function AppShell({
  user,
  breadcrumbs,
  rightBlock,
  children,
}: {
  user: ShellUser;
  breadcrumbs: BreadcrumbItem[];
  rightBlock?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [locale, setLocale] = useState<Locale>("en");
  const [signingOut, setSigningOut] = useState(false);

  const navItems = getRoleNav(user.role);
  const homeHref = navItems[0]?.href ?? "/";

  useEffect(() => {
    const saved = window.localStorage.getItem("wpcsc-theme");
    const dark = saved === "dark";
    setIsDark(dark);
    document.documentElement.classList.toggle("dark", dark);

    const savedLocale = window.localStorage.getItem("wpcsc-locale");
    if (savedLocale === "am" || savedLocale === "en") {
      setLocale(savedLocale);
      document.documentElement.lang = savedLocale;
    }
  }, []);

  function toggleLocale() {
    const next: Locale = locale === "en" ? "am" : "en";
    setLocale(next);
    document.documentElement.lang = next;
    window.localStorage.setItem("wpcsc-locale", next);
  }

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("wpcsc-theme", next ? "dark" : "light");
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await clearAllOfflineExamData();
      await fetch("/api/v1/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const nowDate = new Date();
  const todayFormatted = new Intl.DateTimeFormat("en-ET", {
    timeZone: COLLEGE_INFO.timezone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(nowDate);
  const ethiopianFormatted = formatEthiopianDate(nowDate, locale);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* WCAG 2.1 AA Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-[8px] focus:bg-[var(--brand-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        {translate(locale, "a11y.skipToMain")}
      </a>
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:hidden"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setLeftOpen((v) => !v)}
              className="hidden h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:inline-flex"
              aria-label={leftOpen ? "Collapse navigation drawer" : "Expand navigation drawer"}
            >
              {leftOpen ? (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <Link href={homeHref} className="flex min-w-0 items-center gap-2.5">
              <Image
                src={COLLEGE_INFO.logoPath}
                alt={`${COLLEGE_INFO.fullName} logo`}
                width={150}
                height={36}
                priority
                className="h-8 w-auto shrink-0 object-contain"
              />
              <span className="hidden truncate text-sm font-semibold text-[var(--text-primary)] sm:inline">
                {COLLEGE_INFO.appName}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              className="inline-flex h-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label={
                locale === "en" ? "Switch language to Amharic" : "Switch language to English"
              }
            >
              {locale === "en" ? "አማ" : "EN"}
            </button>

            <button
              type="button"
              onClick={toggleLocale}
              className="inline-flex h-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label={
                locale === "en" ? "Switch language to Amharic" : "Switch language to English"
              }
            >
              {locale === "en" ? "አማ" : "EN"}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <Link
              href="/notifications"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className="hidden h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] xl:inline-flex"
              aria-label={rightOpen ? "Hide info drawer" : "Show info drawer"}
            >
              {rightOpen ? (
                <PanelRightClose className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <div className="hidden border-l border-[var(--border-subtle)] pl-3 text-right md:block">
              <p className="max-w-[180px] truncate text-sm font-medium text-[var(--text-primary)]">
                {user.fullName}
              </p>
              <p className="text-xs text-[var(--text-muted)]">{user.roleLabel}</p>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{signingOut ? "Signing out" : "Sign out"}</span>
            </button>
          </div>
        </div>
      </header>

      <Breadcrumbs items={breadcrumbs} />

      {/* Mobile Navigation Overlay */}
      {mobileMenuOpen ? (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:hidden">
          <div className="mb-3 border-b border-[var(--border-subtle)] pb-2">
            <p className="text-sm font-semibold text-[var(--text-primary)]">{user.fullName}</p>
            <p className="text-xs text-[var(--text-muted)]">{user.roleLabel}</p>
          </div>
          <nav aria-label="Mobile navigation" className="space-y-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[8px] px-3 py-2 text-sm font-medium",
                    active
                      ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <NavIcon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      ) : null}

      {/* Main Moodle-style 3-column layout */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-6 sm:px-6">
        {/* Left Collapsible Drawer */}
        {leftOpen ? (
          <aside aria-label="Portal navigation" className="hidden w-60 shrink-0 lg:block">
            <div className="sticky top-24 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Navigation
              </p>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                      )}
                      aria-current={active ? "page" : undefined}
                    >
                      <NavIcon name={item.icon} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          </aside>
        ) : null}

        {/* Primary Content */}
        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>

        {/* Right Collapsible Drawer (Blocks) */}
        {rightOpen ? (
          <aside aria-label="Context blocks" className="hidden w-72 shrink-0 space-y-4 xl:block">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <CalendarDays className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                <span>{translate(locale, "calendar.title")}</span>
              </div>
              <p className="mt-2 text-sm text-[var(--text-primary)]">{todayFormatted}</p>
              <p className="mt-1 text-xs font-medium text-[var(--brand-primary)]">
                {translate(locale, "calendar.ethiopian")}: {ethiopianFormatted}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Timezone: {COLLEGE_INFO.timezone}
              </p>
            </div>
            {rightBlock}
          </aside>
        ) : null}
      </div>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--text-muted)] sm:px-6">
          <span>
            {COLLEGE_INFO.fullName} &middot; {COLLEGE_INFO.location}
          </span>
          <span>
            {COLLEGE_INFO.phone} &middot; {COLLEGE_INFO.email}
          </span>
        </div>
      </footer>
    </div>
  );
}
