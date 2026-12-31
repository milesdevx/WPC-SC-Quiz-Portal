"use client";

import { GraduationCap, HelpCircle, X } from "lucide-react";
import { useEffect, useState } from "react";

const TEAM_MEMBERS: Array<{ no: number; name: string; id: string }> = [
  { no: 1, name: "Ababu Amare", id: "TTBSE/533/14" },
  { no: 2, name: "Abayneh Abire", id: "TTBSE/534/14" },
  { no: 3, name: "Abrham Getachew", id: "TTBSE/535/14" },
  { no: 4, name: "Bezaye Stotaw", id: "TTBSE/536/14" },
  { no: 5, name: "Birhan Demamu", id: "TTBSE/537/14" },
  { no: 6, name: "Desalegn Serkalem", id: "TTBSE/538/14" },
  { no: 7, name: "Jilalu Muzeyin", id: "TTBSE/539/14" },
  { no: 8, name: "Mabezu Muzeyen", id: "TTBSE/540/14" },
  { no: 9, name: "Mohamed Delil", id: "TTBSE/541/14" },
  { no: 10, name: "Samual Tsegaya", id: "TTBSE/543/14" },
  { no: 11, name: "Seyum Libework", id: "TTBSE/544/14" },
  { no: 12, name: "Zekia Mossa", id: "TTBSE/547/14" },
  { no: 13, name: "Mkuanint Girma", id: "TTBSE/125/13" },
];

export function StudentInfoModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* Floating Bottom-Right Help / Student Information Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Student Information"
        aria-label="Student Information"
        className="fixed right-5 bottom-5 z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-white/95 text-[var(--text-primary)] shadow-lg backdrop-blur-xs transition-all hover:scale-105 hover:bg-white hover:text-[var(--brand-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-primary)]"
      >
        <HelpCircle className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Modal Popup */}
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-info-modal-title"
        >
          <button
            type="button"
            aria-label="Close Student Information popup"
            onClick={() => setOpen(false)}
            className="absolute inset-0 cursor-default bg-black/55 backdrop-blur-[2px]"
          />

          <div className="wpcsc-step-fade-in relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--brand-primary-soft)]/60 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--brand-primary)] text-white shadow-xs">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="student-info-modal-title"
                    className="text-base font-bold tracking-tight text-[var(--text-primary)]"
                  >
                    Submitted to: Tesfaye Y. MSc
                  </h2>
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    WPTC-SC Quiz Portal &middot; Project Team
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto px-5 py-4">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Prepared by:
              </p>

              <div className="overflow-hidden rounded-[10px] border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="w-12 py-2.5 pl-3.5 pr-2 text-right">No.</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 pl-2 pr-3.5 text-right">ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    {TEAM_MEMBERS.map((student) => (
                      <tr
                        key={student.id}
                        className="transition-colors hover:bg-[var(--bg-muted)]/40"
                      >
                        <td className="py-2 pl-3.5 pr-2 text-right text-xs tabular-nums text-[var(--text-muted)]">
                          {student.no}
                        </td>
                        <td className="py-2 px-3 font-medium text-[var(--text-primary)]">
                          {student.name}
                        </td>
                        <td className="py-2 pl-2 pr-3.5 text-right font-mono text-xs text-[var(--text-secondary)]">
                          {student.id}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
