"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#f4f6f8] px-4 py-10 text-[#111827]">
        <section className="w-full max-w-md rounded-[8px] border border-[#e5e7eb] bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold">WPTC-SC Quiz Portal is temporarily unavailable</h1>
          <p className="mt-2 text-sm text-[#4b5563]">
            A critical error prevented the application from loading. Please check that the server
            and database are running, then try again.
          </p>
          {error.digest ? (
            <p className="mt-3 text-xs text-[#6b7280]">
              Reference ID: <code className="font-mono">{error.digest}</code>
            </p>
          ) : null}
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex h-10 items-center justify-center rounded-[8px] bg-[#0f4c81] px-4 text-sm font-medium text-white"
            >
              Try again
            </button>
            <a href="/api/v1/health" className="text-sm font-medium text-[#0f4c81] hover:underline">
              View health status
            </a>
          </div>
        </section>
      </body>
    </html>
  );
}
