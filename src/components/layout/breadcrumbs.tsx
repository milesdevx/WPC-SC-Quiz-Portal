import { ChevronRight, Home } from "lucide-react";
import Link from "next/link";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <ol className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-1.5 px-4 py-2 text-sm text-[var(--text-secondary)] sm:px-6">
        <li className="inline-flex items-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1 hover:text-[var(--brand-primary)] hover:underline underline-offset-4"
            aria-label="Home"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </li>
        {items.map((item) => (
          <li key={item.label} className="inline-flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            {item.href ? (
              <Link
                href={item.href}
                className="hover:text-[var(--brand-primary)] hover:underline underline-offset-4"
              >
                {item.label}
              </Link>
            ) : (
              <span className="font-medium text-[var(--text-primary)]" aria-current="page">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
