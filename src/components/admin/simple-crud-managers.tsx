"use client";

import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Layers,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  INITIAL_DEGREE_DEPARTMENTS,
  INITIAL_DEPARTMENTS,
  SAMPLE_MAIN_TVET_CATALOG,
  SAMPLE_SATELLITE_DEGREE_CATALOG,
} from "@/lib/constants";

const CUSTOM_DEPARTMENT_VALUE = "__CUSTOM__";

export function CreateDepartmentForm({
  divisions,
  campuses = [],
  existingDepartments = [],
  defaultCampusId = "",
  defaultDivisionId = "",
}: {
  divisions: Array<{ id: string; code: string; shortName: string }>;
  campuses?: Array<{ id: string; code: string; name: string }>;
  existingDepartments?: Array<{
    name: string;
    colorHex: string;
    campusId: string | null;
    divisionId: string | null;
  }>;
  defaultCampusId?: string;
  defaultDivisionId?: string;
}) {
  const router = useRouter();
  const [campusId, setCampusId] = useState(defaultCampusId || campuses[0]?.id || "");
  const [divisionId, setDivisionId] = useState(defaultDivisionId || divisions[0]?.id || "");
  const [selectedOption, setSelectedOption] = useState("");
  const [selectedProgramGroup, setSelectedProgramGroup] = useState<"DEGREE" | "DIPLOMA" | null>(
    null,
  );
  const [customName, setCustomName] = useState("");
  const [colorHex, setColorHex] = useState("#1b528c");
  const [menuOpen, setMenuOpen] = useState(false);
  const [listFilter, setListFilter] = useState<"ALL" | "DEGREE" | "DIPLOMA">("ALL");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  const isCustom = selectedOption === CUSTOM_DEPARTMENT_VALUE;
  const resolvedName = isCustom ? customName.trim() : selectedOption;

  const { degreeOptions, tvetOptions, totalAvailable, totalAdded } = useMemo(() => {
    const degreeDiv = divisions.find((d) => d.code === "DEGREE");
    const tvetDiv = divisions.find((d) => d.code === "DIPLOMA");

    const buildGroup = (
      programCode: "DEGREE" | "DIPLOMA",
      targetDivId: string | undefined,
      presets: ReadonlyArray<{ name: string; colorHex: string }>,
    ) => {
      const map = new Map<string, { name: string; colorHex: string }>();
      for (const p of presets) {
        const key = p.name.trim().toLowerCase();
        if (!map.has(key)) map.set(key, { name: p.name.trim(), colorHex: p.colorHex });
      }
      for (const existing of existingDepartments) {
        if (targetDivId && existing.divisionId !== targetDivId) continue;
        if (!targetDivId && existing.divisionId) continue;
        const key = existing.name.trim().toLowerCase();
        if (key && !map.has(key)) {
          map.set(key, { name: existing.name.trim(), colorHex: existing.colorHex });
        }
      }
      const addedKeys = new Set(
        existingDepartments
          .filter((d) => {
            if (targetDivId && d.divisionId !== targetDivId) return false;
            if (campusId && d.campusId !== campusId) return false;
            return true;
          })
          .map((d) => d.name.trim().toLowerCase()),
      );
      return Array.from(map.entries())
        .map(([key, item]) => ({
          ...item,
          programCode,
          programLabel: programCode === "DEGREE" ? "Degree" : "TVET",
          alreadyAdded: addedKeys.has(key),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    };

    const deg = buildGroup("DEGREE", degreeDiv?.id, [
      ...INITIAL_DEGREE_DEPARTMENTS,
      ...SAMPLE_SATELLITE_DEGREE_CATALOG,
    ]);
    const tvet = buildGroup("DIPLOMA", tvetDiv?.id, [
      ...INITIAL_DEPARTMENTS,
      ...SAMPLE_MAIN_TVET_CATALOG,
    ]);

    const combined = [...deg, ...tvet];
    return {
      degreeOptions: deg,
      tvetOptions: tvet,
      totalAvailable: combined.filter((o) => !o.alreadyAdded).length,
      totalAdded: combined.filter((o) => o.alreadyAdded).length,
    };
  }, [divisions, existingDepartments, campusId]);

  function handleSelectOption(item: {
    name: string;
    colorHex: string;
    programCode: "DEGREE" | "DIPLOMA";
  }) {
    setSelectedOption(item.name);
    setSelectedProgramGroup(item.programCode);
    setColorHex(item.colorHex);
    setError(null);
    setMenuOpen(false);
    // Sync Program dropdown if that structure is available on the form
    const matchingDiv = divisions.find((d) => d.code === item.programCode);
    if (matchingDiv) setDivisionId(matchingDiv.id);
  }

  function handleSelectCustom() {
    setSelectedOption(CUSTOM_DEPARTMENT_VALUE);
    setSelectedProgramGroup(null);
    setError(null);
    setMenuOpen(false);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!resolvedName) {
      setError("Please select or enter a department name.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campusId: campusId || undefined,
          divisionId: divisionId || undefined,
          name: resolvedName,
          colorHex,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create department.");
        return;
      }
      setSelectedOption("");
      setSelectedProgramGroup(null);
      setCustomName("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const visibleGroups = [
    ...(listFilter === "ALL" || listFilter === "DEGREE"
      ? [{ key: "DEGREE" as const, title: "Degree Programs", items: degreeOptions }]
      : []),
    ...(listFilter === "ALL" || listFilter === "DIPLOMA"
      ? [{ key: "DIPLOMA" as const, title: "TVET Programs", items: tvetOptions }]
      : []),
  ];

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Add department</p>
          <p className="text-xs text-[var(--text-muted)]">
            All Degree and TVET departments are listed below, sorted by program.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-primary-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--brand-primary)]">
          <span>{degreeOptions.length + tvetOptions.length} total</span>
          <span className="text-[var(--text-muted)]">· {totalAvailable} available</span>
          {totalAdded > 0 ? (
            <span className="text-[var(--text-muted)]">· {totalAdded} added</span>
          ) : null}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
        {campuses.length > 0 ? (
          <div className="space-y-1 sm:col-span-3">
            <label
              htmlFor="dept-campus"
              className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
            >
              Campus
            </label>
            <div className="relative">
              <select
                id="dept-campus"
                aria-label="Campus"
                value={campusId}
                onChange={(e) => {
                  setCampusId(e.target.value);
                  setError(null);
                }}
                className="h-10 w-full appearance-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-3 pr-9 text-sm font-medium text-[var(--text-primary)] outline-none transition-all hover:border-[var(--brand-primary)]/50 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15"
              >
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </div>
          </div>
        ) : null}

        <div className={`space-y-1 ${campuses.length > 0 ? "sm:col-span-2" : "sm:col-span-3"}`}>
          <label
            htmlFor="dept-structure"
            className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
          >
            Program
          </label>
          <div className="relative">
            <select
              id="dept-structure"
              aria-label="Academic structure"
              value={divisionId}
              onChange={(e) => {
                setDivisionId(e.target.value);
                setError(null);
              }}
              className="h-10 w-full appearance-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-3 pr-9 text-sm font-medium text-[var(--text-primary)] outline-none transition-all hover:border-[var(--brand-primary)]/50 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15"
            >
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortName}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Custom Program-Sorted Department Dropdown */}
        <div
          ref={dropdownRef}
          className={`relative space-y-1 ${campuses.length > 0 ? "sm:col-span-5" : "sm:col-span-7"}`}
        >
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Department Name
          </span>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className={`flex h-10 w-full items-center justify-between gap-2 rounded-[9px] border bg-[var(--bg-surface)] px-3 text-left text-sm transition-all ${
              menuOpen
                ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/15"
                : "border-[var(--border-strong)] hover:border-[var(--brand-primary)]/50"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              {selectedOption && !isCustom ? (
                <>
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: colorHex }}
                  />
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {selectedOption}
                  </span>
                  {selectedProgramGroup ? (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        selectedProgramGroup === "DEGREE"
                          ? "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                          : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {selectedProgramGroup === "DEGREE" ? "Degree" : "TVET"}
                    </span>
                  ) : null}
                </>
              ) : isCustom ? (
                <span className="font-medium text-[var(--brand-primary)]">
                  + Custom department name
                </span>
              ) : (
                <span className="text-[var(--text-muted)]">
                  Select department (Degree / TVET)...
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
                menuOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {menuOpen ? (
            <div
              role="listbox"
              aria-label="All departments sorted by program"
              className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xl"
            >
              {/* Program Filter Tabs */}
              <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-2">
                {(
                  [
                    {
                      id: "ALL",
                      label: `All (${degreeOptions.length + tvetOptions.length})`,
                    },
                    { id: "DEGREE", label: `Degree (${degreeOptions.length})` },
                    { id: "DIPLOMA", label: `TVET (${tvetOptions.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setListFilter(tab.id)}
                    className={`rounded-[7px] px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      listFilter === tab.id
                        ? "bg-[var(--brand-primary)] text-white shadow-2xs"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Scrollable Grouped List */}
              <div className="max-h-72 overflow-y-auto p-1.5">
                {visibleGroups.map((group) => (
                  <div key={group.key} className="mb-1.5 last:mb-0">
                    <div className="sticky top-0 z-10 flex items-center justify-between rounded-[6px] bg-[var(--bg-muted)] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      <span>{group.title}</span>
                      <span className="tabular-nums text-[var(--text-muted)]">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {group.items.map((opt) => {
                        const isSelected =
                          selectedOption === opt.name && selectedProgramGroup === opt.programCode;
                        return (
                          <button
                            key={`${group.key}-${opt.name}`}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelectOption(opt)}
                            className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-left text-sm transition-colors ${
                              isSelected
                                ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                                : "text-[var(--text-primary)] hover:bg-[var(--bg-muted)]/70"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                                style={{ backgroundColor: opt.colorHex }}
                              />
                              <span className="truncate font-medium">{opt.name}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              {opt.alreadyAdded ? (
                                <span className="rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-success)]">
                                  Added
                                </span>
                              ) : null}
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  opt.programCode === "DEGREE"
                                    ? "bg-[var(--status-info-bg)] text-[var(--status-info)]"
                                    : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                                }`}
                              >
                                {opt.programLabel}
                              </span>
                              {isSelected ? (
                                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Pinned Custom Option */}
              <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-1.5">
                <button
                  type="button"
                  onClick={handleSelectCustom}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-semibold text-[var(--brand-primary)] transition-colors hover:bg-[var(--brand-primary-soft)]"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Custom department name...</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex gap-2 sm:col-span-2">
          <input
            type="color"
            value={colorHex}
            onChange={(e) => setColorHex(e.target.value)}
            aria-label="Department color"
            title="Department accent color"
            className="h-10 w-11 shrink-0 cursor-pointer rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1"
          />
          <Button
            type="submit"
            disabled={busy || !resolvedName}
            className="h-10 flex-1 rounded-[9px] shadow-xs"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add</span>
          </Button>
        </div>
      </div>
      {isCustom ? (
        <Input
          placeholder="Type custom department name (e.g. Biomedical Engineering)"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          required
          autoFocus
        />
      ) : null}
      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--status-danger)]">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function ArchiveButton({ endpoint, label }: { endpoint: string; label: string }) {
  const router = useRouter();
  async function handleArchive() {
    const res = await fetch(endpoint, { method: "DELETE" });
    if (res.ok) router.refresh();
  }
  return (
    <Button size="sm" variant="ghost" aria-label={label} onClick={() => void handleArchive()}>
      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  );
}

export function CreateProgramForm({
  departments,
  programLabel = "Program",
  levelLabel = "Level",
  isDegree = false,
}: {
  departments: Array<{ id: string; code: string; name: string }>;
  programLabel?: string;
  levelLabel?: string;
  isDegree?: boolean;
}) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [name, setName] = useState(departments[0]?.name ?? "");
  const [nameTouched, setNameTouched] = useState(false);
  const [maxLevelRank, setMaxLevelRank] = useState(isDegree ? "4" : "4");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId,
          code,
          name: name.trim() || departments.find((d) => d.id === departmentId)?.name || "",
          maxLevelRank: maxLevelRank ? Number(maxLevelRank) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create program.");
        return;
      }
      setCode("");
      const selectedDept = departments.find((d) => d.id === departmentId);
      setName(selectedDept?.name ?? "");
      setNameTouched(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-5">
        <div className="relative">
          <select
            aria-label="Department"
            value={departmentId}
            onChange={(e) => {
              const nextId = e.target.value;
              setDepartmentId(nextId);
              if (!nameTouched) {
                const match = departments.find((d) => d.id === nextId);
                setName(match?.name ?? "");
              }
            }}
            required
            className="h-10 w-full appearance-none rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-3 pr-9 text-sm font-medium"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
        </div>
        <Input
          placeholder={isDegree ? "Code (e.g. SAT-DEG-CS)" : "Code (e.g. MAIN-TVET-NET)"}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
        />
        <Input
          placeholder={isDegree ? "Name (e.g. Computer Science)" : "Name (e.g. Networking)"}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameTouched(true);
          }}
          required
        />
        <select
          aria-label={`Configured ${levelLabel}`}
          value={maxLevelRank}
          onChange={(e) => setMaxLevelRank(e.target.value)}
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          <option value="1">{isDegree ? "Year I only" : "Level I only"}</option>
          <option value="2">{isDegree ? "Years I–II" : "Levels I–II"}</option>
          <option value="3">{isDegree ? "Years I–III" : "Levels I–III"}</option>
          <option value="4">{isDegree ? "Years I–IV" : "Levels I–IV"}</option>
          <option value="5">{isDegree ? "Years I–V" : "Levels I–V"}</option>
        </select>
        <Button type="submit" disabled={busy}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add {programLabel.toLowerCase()}</span>
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function CreateCourseForm({
  departments,
  studyPrograms = [],
}: {
  departments: Array<{ id: string; code: string; name: string }>;
  studyPrograms?: Array<{ code: string; name: string; departmentId: string }>;
}) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(departments[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [creditHours, setCreditHours] = useState("3");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const deptPrograms = studyPrograms.filter((p) => p.departmentId === departmentId);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ departmentId, code, title, creditHours: Number(creditHours) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create course.");
        return;
      }
      setCode("");
      setTitle("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-5">
        <select
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          required
          className="h-10 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <div>
          <Input
            list="course-study-program-codes"
            placeholder="Code (e.g. ICT101 or CS201)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
          {deptPrograms.length > 0 ? (
            <datalist id="course-study-program-codes">
              {deptPrograms.map((p) => (
                <option key={`${p.departmentId}-${p.code}`} value={p.code}>
                  {p.name}
                </option>
              ))}
            </datalist>
          ) : null}
        </div>
        <Input
          placeholder="Title (e.g. Operating Systems)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          className="sm:col-span-2"
        />
        <div className="flex gap-2">
          <Input
            type="number"
            min={1}
            max={20}
            aria-label="Credit hours"
            title="Credit hours (1–20)"
            placeholder="Credits"
            value={creditHours}
            onChange={(e) => setCreditHours(e.target.value)}
            className="w-20"
          />
          <Button type="submit" disabled={busy} className="flex-1">
            Add
          </Button>
        </div>
      </div>
      {deptPrograms.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[var(--text-muted)]">Study Program codes:</span>
          {deptPrograms.map((p) => (
            <button
              key={`${p.departmentId}-${p.code}`}
              type="button"
              onClick={() => setCode(p.code)}
              className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--brand-primary)] transition-colors hover:bg-[var(--brand-primary-soft)]"
            >
              {p.code}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function CreateSectionForm({
  courses,
  terms,
  levels = [],
  levelLabel = "Level / Year",
  termLabel = "Term",
}: {
  courses: Array<{ id: string; code: string; title: string; programId?: string | null }>;
  terms: Array<{ id: string; code: string; name: string }>;
  levels?: Array<{ id: string; programId: string; name: string; rank: number; kind: string }>;
  levelLabel?: string;
  termLabel?: string;
}) {
  const router = useRouter();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [termId, setTermId] = useState(terms[0]?.id ?? "");
  const [levelId, setLevelId] = useState("");
  const [code, setCode] = useState("SEC-A");
  const [name, setName] = useState("Section A");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedCourse = courses.find((c) => c.id === courseId) ?? null;
  const availableLevels = selectedCourse?.programId
    ? levels.filter((l) => l.programId === selectedCourse.programId)
    : levels;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          termId,
          levelId: levelId || undefined,
          code,
          name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create section.");
        return;
      }
      setMessage(`Created section "${name}" (${code}).`);
      setCode("");
      setName("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs"
    >
      <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] pb-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
          <Layers className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Create section</p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Add a class section to a course and {termLabel.toLowerCase()} before enrolling students
            or assigning instructors.
          </p>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor="sec-course" className="text-xs font-medium text-[var(--text-primary)]">
            Course <span className="text-[var(--status-danger)]">*</span>
          </label>
          <select
            id="sec-course"
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setLevelId("");
            }}
            required
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sec-term" className="text-xs font-medium text-[var(--text-primary)]">
            {termLabel} <span className="text-[var(--status-danger)]">*</span>
          </label>
          <select
            id="sec-term"
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            required
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sec-level" className="text-xs font-medium text-[var(--text-primary)]">
            {levelLabel}
          </label>
          <select
            id="sec-level"
            value={levelId}
            onChange={(e) => setLevelId(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
          >
            <option value="">All / unspecified</option>
            {availableLevels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor="sec-code" className="text-xs font-medium text-[var(--text-primary)]">
            Section code <span className="text-[var(--status-danger)]">*</span>
          </label>
          <Input
            id="sec-code"
            placeholder="e.g. SEC-A"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sec-name" className="text-xs font-medium text-[var(--text-primary)]">
            Section name <span className="text-[var(--status-danger)]">*</span>
          </label>
          <Input
            id="sec-name"
            placeholder="e.g. Section A"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <Button
          type="submit"
          disabled={busy || !courseId || !termId}
          className="h-10 bg-[var(--brand-primary)] px-4 text-white shadow-xs hover:opacity-95"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Create section</span>
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[8px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] p-3 text-sm text-[var(--status-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      ) : null}
    </form>
  );
}

export function CreateTermForm({
  defaultCampusId = "",
  defaultDivisionId = "",
  termLabel = "Term",
  isDegree = false,
}: {
  defaultCampusId?: string;
  defaultDivisionId?: string;
  termLabel?: string;
  isDegree?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [semesterNumber, setSemesterNumber] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isCurrent, setIsCurrent] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const startDateRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          campusId: defaultCampusId || undefined,
          divisionId: defaultDivisionId || undefined,
          academicYear: academicYear || undefined,
          semesterNumber: semesterNumber ? Number(semesterNumber) : undefined,
          startDate,
          endDate,
          isCurrent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to create term.");
        return;
      }
      setName("");
      setAcademicYear("");
      setSemesterNumber("");
      setStartDate("");
      setEndDate("");
      setIsCurrent(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-6 sm:items-end">
        <div className="space-y-1 sm:col-span-2">
          <label htmlFor="term-name" className="text-xs font-medium text-[var(--text-primary)]">
            {termLabel} name
          </label>
          <Input
            id="term-name"
            placeholder={isDegree ? "e.g. 2026/27 Semester I" : "e.g. 2026/27 Term 1"}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="term-year" className="text-xs font-medium text-[var(--text-primary)]">
            Academic year
          </label>
          <Input
            id="term-year"
            placeholder="e.g. 2026/27"
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="term-sem" className="text-xs font-medium text-[var(--text-primary)]">
            Semester #
          </label>
          <select
            id="term-sem"
            value={semesterNumber}
            onChange={(e) => setSemesterNumber(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">Optional</option>
            <option value="1">Semester I</option>
            <option value="2">Semester II</option>
            <option value="3">Term / Sem III</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="term-start" className="text-xs font-medium text-[var(--text-primary)]">
            Start date
          </label>
          <div className="flex items-center gap-1.5">
            <input
              ref={startDateRef}
              id="term-start"
              type="date"
              min="2020-01-01"
              max="2099-12-31"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
              className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Open start date picker"
              onClick={() => startDateRef.current?.showPicker?.()}
              className="h-10 shrink-0 px-2.5"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="term-end" className="text-xs font-medium text-[var(--text-primary)]">
            End date
          </label>
          <div className="flex items-center gap-1.5">
            <input
              ref={endDateRef}
              id="term-end"
              type="date"
              min={startDate || "2020-01-01"}
              max="2099-12-31"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
              className="h-10 min-w-0 flex-1 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)] dark:[color-scheme:dark]"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Open end date picker"
              onClick={() => endDateRef.current?.showPicker?.()}
              className="h-10 shrink-0 px-2.5"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={isCurrent}
            onChange={(e) => setIsCurrent(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
          />
          Set as current active {termLabel.toLowerCase()}
        </label>
        <Button type="submit" disabled={busy}>
          Add {termLabel.toLowerCase()}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}
    </form>
  );
}
