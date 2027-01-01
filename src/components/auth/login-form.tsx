"use client";

import { AlertCircle, Eye, EyeOff, LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LoginForm({
  selfRegistrationEnabled,
  nextPath,
}: {
  selfRegistrationEnabled: boolean;
  nextPath?: string | null;
}) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          ...(nextPath ? { next: nextPath } : {}),
        }),
      });

      const contentType = response.headers.get("content-type") ?? "";
      const data = contentType.includes("application/json") ? await response.json() : null;
      if (!response.ok) {
        setError(
          data?.error?.message ??
            (response.status === 409
              ? "Another device is currently connected to this account."
              : `Unable to sign in (HTTP ${response.status}). Check your details and try again.`),
        );
        return;
      }

      router.push(data?.redirectTo ?? "/");
      router.refresh();
    } catch {
      setError("Network error. Check your connection to the college LAN and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="identifier"
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          Username
        </label>
        <Input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-medium text-[var(--text-primary)]">
          Password
        </label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        <LogIn className="h-4 w-4" aria-hidden="true" />
        <span>{submitting ? "Signing in..." : "Sign in"}</span>
      </Button>

      {selfRegistrationEnabled ? (
        <p className="text-center text-sm text-[var(--text-secondary)]">
          New student?{" "}
          <Link
            href="/register"
            className="font-medium text-[var(--brand-primary)] hover:underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
      ) : (
        <p className="text-center text-xs text-[var(--text-muted)]">
          Need an account? Contact your department administrator.
        </p>
      )}
    </form>
  );
}
