import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const toneClasses: Record<BadgeTone, string> = {
  neutral: "border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)]",
  info: "border-[var(--brand-primary)]/25 bg-[var(--status-info-bg)] text-[var(--status-info)]",
  success:
    "border-[var(--status-success)]/25 bg-[var(--status-success-bg)] text-[var(--status-success)]",
  warning:
    "border-[var(--status-warning)]/25 bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  danger:
    "border-[var(--status-danger)]/25 bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        toneClasses[tone],
        className,
      )}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}
