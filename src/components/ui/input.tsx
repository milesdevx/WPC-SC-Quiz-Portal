import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: string;
}

export function Input({ className, error, ...props }: InputProps) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-[8px] border bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-60",
        error ? "border-[var(--status-danger)]" : "border-[var(--border-strong)]",
        className,
      )}
      aria-invalid={error ? true : undefined}
      {...props}
    />
  );
}
