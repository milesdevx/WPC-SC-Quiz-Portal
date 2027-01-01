"use client";

import {
  Activity,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronDown,
  FileSpreadsheet,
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
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Role } from "@/generated/prisma/client";
import { formatEthiopianDate } from "@/lib/calendar-ethiopian";
import { COLLEGE_INFO } from "@/lib/constants";
import { clearAllOfflineExamData } from "@/lib/exam-offline-queue";
import { clearAllExamSessionStorage } from "@/lib/exam-page-cache";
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
  icon: "dashboard" | "settings" | "audit" | "health" | "users" | "import" | "academic" | "courses";
}

interface NavSection {
  title: string;
  items: NavLinkItem[];
}

function getRoleNavSections(role: Role): NavSection[] {
  switch (role) {
    case "SUPERADMIN":
      return [
        {
          title: "Navigation",
          items: [
            { label: "Dashboard", href: "/admin", icon: "dashboard" },
            { label: "Academic Management", href: "/admin/academic", icon: "academic" },
            { label: "Users", href: "/admin/users", icon: "users" },
            { label: "CSV Import", href: "/admin/users/import", icon: "import" },
          ],
        },
        {
          title: "System Administration",
          items: [
            { label: "Settings", href: "/super/settings", icon: "settings" },
            { label: "System Health", href: "/super/health", icon: "health" },
            { label: "Audit Log", href: "/super/audit", icon: "audit" },
          ],
        },
      ];
    case "ADMIN":
      return [
        {
          title: "Navigation",
          items: [
            { label: "Dashboard", href: "/admin", icon: "dashboard" },
            { label: "Academic Management", href: "/admin/academic", icon: "academic" },
            { label: "Users", href: "/admin/users", icon: "users" },
            { label: "CSV Import", href: "/admin/users/import", icon: "import" },
          ],
        },
      ];
    case "DEPT_HEAD":
      return [
        {
          title: "Navigation",
          items: [
            { label: "Dashboard", href: "/head", icon: "dashboard" },
            { label: "Academic Management", href: "/admin/academic", icon: "academic" },
            { label: "Users", href: "/admin/users", icon: "users" },
            { label: "Question Bank", href: "/teach/questions", icon: "courses" },
            { label: "Approvals", href: "/head/approvals", icon: "audit" },
            { label: "Reports", href: "/head/reports", icon: "audit" },
          ],
        },
      ];
    case "INSTRUCTOR":
      return [
        {
          title: "Navigation",
          items: [
            { label: "Dashboard", href: "/teach", icon: "dashboard" },
            { label: "Question Bank", href: "/teach/questions", icon: "courses" },
            { label: "Manage Quiz", href: "/teach/quizzes/new", icon: "academic" },
          ],
        },
      ];
    case "STUDENT":
      return [
        {
          title: "Navigation",
          items: [
            { label: "Dashboard", href: "/student", icon: "dashboard" },
            { label: "My Quizzes", href: "/student/quizzes", icon: "courses" },
            { label: "My Results", href: "/student/results", icon: "audit" },
          ],
        },
      ];
  }
}

function isNavItemActive(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  // Exact match for role roots and Users (so /admin/users/import only activates CSV Import)
  if (
    href === "/admin" ||
    href === "/head" ||
    href === "/teach" ||
    href === "/student" ||
    href === "/super/settings"
  ) {
    return false;
  }
  if (href === "/admin/users") {
    return pathname.startsWith("/admin/users/") && !pathname.startsWith("/admin/users/import");
  }
  return pathname.startsWith(`${href}/`);
}

function NavIcon({ name }: { name: NavLinkItem["icon"] }) {
  const cls = "h-4 w-4 shrink-0";
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={cls} aria-hidden="true" />;
    case "settings":
      return <Settings className={cls} aria-hidden="true" />;
    case "health":
      return <Activity className={cls} aria-hidden="true" />;
    case "audit":
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case "users":
      return <Users className={cls} aria-hidden="true" />;
    case "import":
      return <FileSpreadsheet className={cls} aria-hidden="true" />;
    case "academic":
    case "courses":
      return <BookOpen className={cls} aria-hidden="true" />;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return (parts[0]?.slice(0, 2) ?? "U").toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isDark, setIsDark] = useState(false);
  const [locale, setLocale] = useState<Locale>("en");
  const [signingOut, setSigningOut] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const lastSavedPathRef = useRef<string | null>(null);

  const navSections = getRoleNavSections(user.role);
  const homeHref = navSections[0]?.items[0]?.href ?? "/";
  const initials = getInitials(user.fullName);

  useEffect(() => {
    if (!user.id) return;
    let active = true;
    fetch("/api/v1/preferences", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.preferences) return;
        const p = data.preferences as {
          preferredLocale?: Locale;
          theme?: "light" | "dark";
          sidebarOpen?: boolean;
          density?: "compact" | "default" | "large";
        };
        if (typeof p.theme === "string") {
          const dark = p.theme === "dark";
          setIsDark(dark);
          document.documentElement.classList.toggle("dark", dark);
        }
        if (p.preferredLocale === "am" || p.preferredLocale === "en") {
          setLocale(p.preferredLocale);
          document.documentElement.lang = p.preferredLocale;
        }
        if (typeof p.sidebarOpen === "boolean") {
          setLeftOpen(p.sidebarOpen);
        }
        if (p.density === "compact" || p.density === "default" || p.density === "large") {
          document.documentElement.dataset.density = p.density;
        }
      })
      .catch(() => {
        // Keep defaults if offline
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  // Debounced persistence of the user's last visited authorized page
  useEffect(() => {
    if (!pathname || pathname === "/") return;
    const currentFullPath = `${pathname}${window.location.search ?? ""}`;
    if (lastSavedPathRef.current === currentFullPath) return;

    const timer = window.setTimeout(() => {
      lastSavedPathRef.current = currentFullPath;
      void fetch("/api/v1/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lastVisitedPath: currentFullPath }),
      }).catch(() => {
        // Ignore offline/network failures for page-tracking
      });
    }, 600);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    let active = true;
    const loadUnread = () => {
      fetch("/api/v1/notifications", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && data && typeof data.unreadCount === "number") {
            setUnreadCount(data.unreadCount);
          }
        })
        .catch(() => {
          // Ignore offline/network failures for badge indicator
        });
    };

    void pathname;
    loadUnread();
    window.addEventListener("wpcsc:notifications-updated", loadUnread);
    return () => {
      active = false;
      window.removeEventListener("wpcsc:notifications-updated", loadUnread);
    };
  }, [pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setAccountMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [accountMenuOpen]);

  function toggleLeftSidebar() {
    setLeftOpen((prev) => {
      const next = !prev;
      void fetch("/api/v1/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sidebarOpen: next }),
      }).catch(() => {});
      return next;
    });
  }

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    void fetch("/api/v1/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: next ? "dark" : "light" }),
    }).catch(() => {});
  }

  async function handleSignOut() {
    setSigningOut(true);
    setAccountMenuOpen(false);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" }).catch(() => {});
      await clearAllOfflineExamData().catch(() => {});
      clearAllExamSessionStorage();
      router.push("/login?reason=signed_out");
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
          {/* Left: Collapse toggle + Logo + App name */}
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
              onClick={toggleLeftSidebar}
              className="hidden h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:inline-flex"
              aria-label={leftOpen ? "Collapse navigation drawer" : "Expand navigation drawer"}
              title={leftOpen ? "Collapse sidebar" : "Expand sidebar"}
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

          {/* Right: Theme, Notifications, Right Drawer Toggle, Account Dropdown */}
          <div className="flex items-center gap-2">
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
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              aria-label={
                unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
              }
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 ? (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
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

            {/* User Account Dropdown Menu */}
            <div className="relative pl-1" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label="Open account menu"
                className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-sm hover:bg-[var(--bg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-primary)] text-[11px] font-semibold text-white">
                  {initials}
                </span>
                <span className="hidden max-w-[130px] truncate text-xs font-medium text-[var(--text-primary)] md:inline">
                  {user.fullName}
                </span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150",
                    accountMenuOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>

              {accountMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl ring-1 ring-black/5"
                >
                  <div className="h-1 w-full bg-[var(--brand-primary)]" />
                  <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/55 px-4 py-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)] text-xs font-bold text-white ring-2 ring-[var(--brand-primary-soft)]">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {user.fullName}
                      </p>
                      <span className="mt-0.5 inline-flex items-center rounded-full bg-[var(--brand-primary-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-primary)]">
                        {user.roleLabel}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-0.5 p-1.5">
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                        <UserCircle className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Profile</span>
                    </Link>
                    <Link
                      href="/change-password"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--status-info-bg)] text-[var(--status-info)]">
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>Change Password</span>
                    </Link>
                    <Link
                      href="/notifications"
                      role="menuitem"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--status-warning-bg)] text-[var(--status-warning)]">
                          <Bell className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span>Notifications</span>
                      </span>
                      {unreadCount > 0 ? (
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      ) : null}
                    </Link>
                  </div>

                  <div className="border-t border-[var(--border-subtle)] p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={signingOut}
                      onClick={() => void handleSignOut()}
                      className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400">
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>{signingOut ? "Signing out…" : "Logout"}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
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
          <nav aria-label="Mobile navigation" className="space-y-4">
            {navSections.map((section) => (
              <div key={section.title} className="space-y-1">
                <p className="px-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  {section.title}
                </p>
                {section.items.map((item) => {
                  const active = isNavItemActive(pathname, item.href);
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
                      aria-current={active ? "page" : undefined}
                    >
                      <NavIcon name={item.icon} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>
      ) : null}

      {/* Main Moodle-style 3-column layout */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-6 px-4 py-6 sm:px-6">
        {/* Left Collapsible Drawer (full or compact icon rail with tooltips) */}
        <aside
          aria-label="Portal navigation"
          className={cn(
            "hidden shrink-0 transition-[width] duration-150 lg:block",
            leftOpen ? "w-60" : "w-14",
          )}
        >
          <div className="sticky top-24 space-y-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
            {navSections.map((section, idx) => (
              <div
                key={section.title}
                className={cn(
                  "space-y-1",
                  idx > 0 ? "border-t border-[var(--border-subtle)] pt-3" : "",
                )}
              >
                {leftOpen ? (
                  <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    {section.title}
                  </p>
                ) : null}
                <nav aria-label={section.title} className="space-y-0.5">
                  {section.items.map((item) => {
                    const active = isNavItemActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={leftOpen ? undefined : item.label}
                        aria-label={leftOpen ? undefined : item.label}
                        className={cn(
                          "flex items-center rounded-[8px] text-sm font-medium transition-colors",
                          leftOpen ? "gap-2.5 px-2.5 py-2" : "justify-center p-2",
                          active
                            ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]",
                        )}
                        aria-current={active ? "page" : undefined}
                      >
                        <NavIcon name={item.icon} />
                        {leftOpen ? <span className="truncate">{item.label}</span> : null}
                      </Link>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        </aside>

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
          <span>{COLLEGE_INFO.email}</span>
        </div>
      </footer>
    </div>
  );
}
