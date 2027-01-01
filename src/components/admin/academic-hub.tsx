"use client";

import {
  ArrowUpDown,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  GraduationCap,
  Layers,
  Library,
  MapPin,
  Search,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EditDepartmentButton,
  EditProgramButton,
  EditTermButton,
} from "@/components/admin/edit-academic-modals";
import { EditCourseButton } from "@/components/admin/edit-course-modal";
import { EditSectionButton } from "@/components/admin/edit-section-modal";
import { SectionRosterPanel } from "@/components/admin/section-roster-panel";
import {
  ArchiveButton,
  CreateCourseForm,
  CreateDepartmentForm,
  CreateProgramForm,
  CreateSectionForm,
  CreateTermForm,
} from "@/components/admin/simple-crud-managers";
import { Badge } from "@/components/ui/badge";

export type AcademicTab = "departments" | "programs" | "courses" | "sections" | "terms";

export interface HubCampus {
  id: string;
  code: string;
  name: string;
  location: string | null;
  divisionId: string;
  structureOfferings: Array<{ divisionId: string; isEnabled: boolean }>;
}

export interface HubDivision {
  id: string;
  code: string;
  shortName: string;
}

export interface HubDepartment {
  id: string;
  code: string;
  name: string;
  colorHex: string;
  divisionId: string | null;
  campusId: string | null;
  division: { code: string; shortName: string } | null;
  campus: { id: string; code: string; name: string } | null;
  _count: { courses: number; programs: number; users: number };
}

export interface HubLevel {
  id: string;
  programId: string;
  name: string;
  rank: number;
  kind: string;
}

export interface HubProgram {
  id: string;
  code: string;
  name: string;
  divisionId: string | null;
  campusId: string | null;
  departmentId: string;
  department: { code: string; name: string };
  campus: { id: string; code: string; name: string } | null;
  division: { code: string; shortName: string } | null;
  levels: Array<{ id: string; name: string; rank: number; kind: string }>;
}

export interface HubCourse {
  id: string;
  code: string;
  title: string;
  creditHours: number;
  divisionId: string | null;
  campusId: string | null;
  departmentId: string;
  programId: string | null;
  campus: { id: string; code: string; name: string } | null;
  division: { code: string; shortName: string } | null;
  department: { code: string; name: string };
  _count: { sections: number };
}

export interface HubSection {
  id: string;
  code: string;
  name: string;
  courseId: string;
  levelId: string | null;
  level: { id: string; name: string; rank: number; kind: string } | null;
  course: {
    code: string;
    title: string;
    divisionId: string | null;
    campusId: string | null;
    campus: { code: string; name: string } | null;
    division: { code: string; shortName: string } | null;
  };
  term: {
    code: string;
    name: string;
    academicYear: string | null;
    semesterNumber: number | null;
  };
  _count: { enrollments: number };
}

export interface HubTerm {
  id: string;
  code: string;
  name: string;
  campusId: string | null;
  divisionId: string | null;
  academicYear: string | null;
  semesterNumber: number | null;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  campus: { code: string; name: string } | null;
  division: { code: string; shortName: string } | null;
}

export function AcademicHub({
  actorRole,
  initialTab,
  initialDeptId,
  campuses,
  divisions,
  departments,
  programs,
  levels,
  courses,
  sections,
  terms,
}: {
  actorRole: string;
  initialTab: AcademicTab;
  initialDeptId?: string | null;
  campuses: HubCampus[];
  divisions: HubDivision[];
  departments: HubDepartment[];
  programs: HubProgram[];
  levels: HubLevel[];
  courses: HubCourse[];
  sections: HubSection[];
  terms: HubTerm[];
}) {
  const router = useRouter();
  const isDeptHead = actorRole === "DEPT_HEAD";
  const isSuperadmin = actorRole === "SUPERADMIN";
  const allowedTabs: { id: AcademicTab; label: string; icon: typeof Building2; count: number }[] =
    useMemo(() => {
      const all: { id: AcademicTab; label: string; icon: typeof Building2; count: number }[] = [
        { id: "departments", label: "Departments", icon: Building2, count: departments.length },
        { id: "programs", label: "Programs", icon: Layers, count: programs.length },
        { id: "courses", label: "Courses", icon: Library, count: courses.length },
        { id: "terms", label: "Terms", icon: CalendarDays, count: terms.length },
        { id: "sections", label: "Sections & Roster", icon: Users, count: sections.length },
      ];
      return isDeptHead ? all.filter((t) => t.id === "courses" || t.id === "sections") : all;
    }, [
      isDeptHead,
      departments.length,
      programs.length,
      courses.length,
      sections.length,
      terms.length,
    ]);

  const safeInitial = allowedTabs.some((t) => t.id === initialTab)
    ? initialTab
    : (allowedTabs[0]?.id ?? "courses");
  const [activeTab, setActiveTab] = useState<AcademicTab>(safeInitial);
  const [campusFilter, setCampusFilter] = useState<string>("ALL");
  const [divisionFilter, setDivisionFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<
    "PROGRAM" | "NAME_ASC" | "NAME_DESC" | "CAMPUS" | "COURSES_DESC" | "USERS_DESC"
  >("PROGRAM");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [togglingStructure, setTogglingStructure] = useState<string | null>(null);
  const validInitialDept =
    initialDeptId && departments.some((d) => d.id === initialDeptId) ? initialDeptId : null;
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(validInitialDept);
  const [setupStarted, setSetupStarted] = useState<boolean>(
    isDeptHead || Boolean(validInitialDept),
  );
  const [isNewSetupMode, setIsNewSetupMode] = useState<boolean>(false);

  const selectedCampus = useMemo(
    () => (campusFilter === "ALL" ? null : (campuses.find((c) => c.id === campusFilter) ?? null)),
    [campuses, campusFilter],
  );

  // Academic structures enabled for the currently selected campus
  const availableDivisionsForCampus = useMemo(() => {
    if (!selectedCampus) return divisions;
    const offerings = selectedCampus.structureOfferings;
    if (offerings.length === 0) {
      return divisions.filter((d) => d.id === selectedCampus.divisionId);
    }
    const enabledIds = new Set(offerings.filter((o) => o.isEnabled).map((o) => o.divisionId));
    return divisions.filter((d) => enabledIds.has(d.id));
  }, [selectedCampus, divisions]);

  const activeDivision = useMemo(
    () =>
      divisionFilter === "ALL"
        ? availableDivisionsForCampus.length === 1
          ? availableDivisionsForCampus[0]
          : null
        : (divisions.find((d) => d.id === divisionFilter) ?? null),
    [divisionFilter, availableDivisionsForCampus, divisions],
  );
  const isDegreeContext = activeDivision?.code === "DEGREE";
  const programLabel = isDegreeContext ? "Study Program" : "Occupational Program";
  const levelLabel = isDegreeContext ? "Academic Year" : "TVET Level";
  const termLabel = isDegreeContext ? "Semester" : "Term / Semester";

  async function toggleCampusStructure(campusId: string, divisionId: string, isEnabled: boolean) {
    const key = `${campusId}:${divisionId}`;
    setTogglingStructure(key);
    try {
      const res = await fetch(`/api/v1/campuses/${campusId}/structures`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ divisionId, isEnabled }),
      });
      if (res.ok) {
        if (!isEnabled && divisionFilter === divisionId) {
          setDivisionFilter("ALL");
        }
        router.refresh();
      }
    } finally {
      setTogglingStructure(null);
    }
  }

  function switchTab(tab: AcademicTab) {
    setActiveTab(tab);
    const deptParam = selectedDeptId ? `&deptId=${encodeURIComponent(selectedDeptId)}` : "";
    router.replace(`/admin/academic?tab=${tab}${deptParam}`, { scroll: false });
  }

  function startGuidedSetup(deptId: string) {
    setIsNewSetupMode(false);
    setSelectedDeptId(deptId);
    setSetupStarted(true);
    setActiveTab("departments");
    router.replace(`/admin/academic?tab=departments&deptId=${encodeURIComponent(deptId)}`, {
      scroll: false,
    });
  }

  function startNewProgramSetup() {
    setIsNewSetupMode(true);
    setSelectedDeptId(null);
    setSetupStarted(true);
    setActiveTab("departments");
    router.replace("/admin/academic?tab=departments", { scroll: false });
  }

  function switchProgramContext() {
    setIsNewSetupMode(false);
    setSetupStarted(false);
    router.replace("/admin/academic", { scroll: false });
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const scopedDepartments = useMemo(() => {
    const filtered = departments.filter((d) => {
      if (campusFilter !== "ALL" && d.campusId !== campusFilter) return false;
      if (divisionFilter !== "ALL" && d.divisionId !== divisionFilter) return false;
      if (normalizedQuery) {
        return (
          d.name.toLowerCase().includes(normalizedQuery) ||
          d.code.toLowerCase().includes(normalizedQuery) ||
          (d.campus?.name.toLowerCase().includes(normalizedQuery) ?? false) ||
          (d.division?.shortName.toLowerCase().includes(normalizedQuery) ?? false)
        );
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "PROGRAM": {
          const divCmp = (a.division?.shortName ?? "").localeCompare(b.division?.shortName ?? "");
          if (divCmp !== 0) return divCmp;
          const campCmp = (a.campus?.name ?? "").localeCompare(b.campus?.name ?? "");
          if (campCmp !== 0) return campCmp;
          return a.name.localeCompare(b.name);
        }
        case "NAME_DESC":
          return b.name.localeCompare(a.name);
        case "CAMPUS": {
          const campCmp = (a.campus?.name ?? "").localeCompare(b.campus?.name ?? "");
          if (campCmp !== 0) return campCmp;
          return a.name.localeCompare(b.name);
        }
        case "COURSES_DESC":
          return b._count.courses - a._count.courses || a.name.localeCompare(b.name);
        case "USERS_DESC":
          return b._count.users - a._count.users || a.name.localeCompare(b.name);
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [departments, campusFilter, divisionFilter, normalizedQuery, sortBy]);
  const selectedDept = useMemo(
    () => departments.find((d) => d.id === selectedDeptId) ?? null,
    [departments, selectedDeptId],
  );
  const activeDeptIdForScope = setupStarted && !isDeptHead && selectedDept ? selectedDept.id : null;
  const scopedPrograms = useMemo(() => {
    const filtered = programs.filter((p) => {
      if (activeDeptIdForScope) {
        if (p.departmentId !== activeDeptIdForScope) return false;
      } else {
        if (campusFilter !== "ALL" && p.campusId !== campusFilter) return false;
        if (divisionFilter !== "ALL" && p.divisionId !== divisionFilter) return false;
      }
      if (normalizedQuery) {
        return (
          p.name.toLowerCase().includes(normalizedQuery) ||
          p.code.toLowerCase().includes(normalizedQuery) ||
          p.department.name.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === "PROGRAM") {
        const divCmp = (a.division?.shortName ?? "").localeCompare(b.division?.shortName ?? "");
        if (divCmp !== 0) return divCmp;
        return a.name.localeCompare(b.name);
      }
      if (sortBy === "NAME_DESC") return b.name.localeCompare(a.name);
      if (sortBy === "CAMPUS") {
        const campCmp = (a.campus?.name ?? "").localeCompare(b.campus?.name ?? "");
        if (campCmp !== 0) return campCmp;
        return a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
  }, [programs, campusFilter, divisionFilter, activeDeptIdForScope, normalizedQuery, sortBy]);
  const scopedCourses = useMemo(() => {
    const filtered = courses.filter((c) => {
      if (activeDeptIdForScope) {
        if (c.departmentId !== activeDeptIdForScope) return false;
      } else {
        if (campusFilter !== "ALL" && c.campusId !== campusFilter) return false;
        if (divisionFilter !== "ALL" && c.divisionId !== divisionFilter) return false;
      }
      if (normalizedQuery) {
        return (
          c.title.toLowerCase().includes(normalizedQuery) ||
          c.code.toLowerCase().includes(normalizedQuery) ||
          c.department.name.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === "PROGRAM") {
        const divCmp = (a.division?.shortName ?? "").localeCompare(b.division?.shortName ?? "");
        if (divCmp !== 0) return divCmp;
        return a.code.localeCompare(b.code);
      }
      if (sortBy === "NAME_DESC") return b.title.localeCompare(a.title);
      if (sortBy === "CAMPUS") {
        const campCmp = (a.campus?.name ?? "").localeCompare(b.campus?.name ?? "");
        if (campCmp !== 0) return campCmp;
        return a.code.localeCompare(b.code);
      }
      if (sortBy === "COURSES_DESC") return b._count.sections - a._count.sections;
      return a.title.localeCompare(b.title);
    });
  }, [courses, campusFilter, divisionFilter, activeDeptIdForScope, normalizedQuery, sortBy]);
  const scopedSections = useMemo(() => {
    const allowedCourseIds = activeDeptIdForScope ? new Set(scopedCourses.map((c) => c.id)) : null;
    return sections.filter((s) => {
      if (allowedCourseIds && !allowedCourseIds.has(s.courseId)) return false;
      if (!allowedCourseIds) {
        if (campusFilter !== "ALL" && s.course.campusId !== campusFilter) return false;
        if (divisionFilter !== "ALL" && s.course.divisionId !== divisionFilter) return false;
      }
      if (normalizedQuery) {
        return (
          s.code.toLowerCase().includes(normalizedQuery) ||
          s.name.toLowerCase().includes(normalizedQuery) ||
          s.course.code.toLowerCase().includes(normalizedQuery) ||
          s.course.title.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    });
  }, [
    sections,
    campusFilter,
    divisionFilter,
    activeDeptIdForScope,
    scopedCourses,
    normalizedQuery,
  ]);
  const scopedTerms = useMemo(() => {
    return terms.filter((t) => {
      if (campusFilter !== "ALL" && t.campusId && t.campusId !== campusFilter) return false;
      if (divisionFilter !== "ALL" && t.divisionId && t.divisionId !== divisionFilter) return false;
      if (normalizedQuery) {
        return (
          t.name.toLowerCase().includes(normalizedQuery) ||
          t.code.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    });
  }, [terms, campusFilter, divisionFilter, normalizedQuery]);

  const scopedCampuses = selectedCampus ? [selectedCampus] : campuses;
  const scopedDivisions =
    divisionFilter === "ALL"
      ? availableDivisionsForCampus
      : availableDivisionsForCampus.filter((d) => d.id === divisionFilter);

  const setupSteps = [
    {
      step: 1,
      tab: "departments" as AcademicTab,
      title: "Departments",
      hint: isNewSetupMode
        ? "Create your first department"
        : scopedDepartments.length > 0
          ? `${scopedDepartments.length} added`
          : "Campus departments",
      done: isNewSetupMode ? false : scopedDepartments.length > 0,
    },
    {
      step: 2,
      tab: "programs" as AcademicTab,
      title: `${programLabel}s`,
      hint: isNewSetupMode
        ? `${levelLabel} I–V`
        : scopedPrograms.length > 0
          ? `${scopedPrograms.length} added`
          : `${levelLabel} I–V`,
      done: isNewSetupMode ? false : scopedPrograms.length > 0,
    },
    {
      step: 3,
      tab: "courses" as AcademicTab,
      title: "Courses",
      hint: isNewSetupMode
        ? "Add courses"
        : scopedCourses.length > 0
          ? `${scopedCourses.length} added`
          : "Add courses",
      done: isNewSetupMode ? false : scopedCourses.length > 0,
    },
    {
      step: 4,
      tab: "terms" as AcademicTab,
      title: `${termLabel}s`,
      hint: isNewSetupMode
        ? "Academic year & dates"
        : scopedTerms.length > 0
          ? `${scopedTerms.length} added`
          : "Academic year & dates",
      done: isNewSetupMode ? false : scopedTerms.length > 0,
    },
    {
      step: 5,
      tab: "sections" as AcademicTab,
      title: "Sections & Roster",
      hint: isNewSetupMode
        ? "Assign staff & students"
        : scopedSections.length > 0
          ? `${scopedSections.length} added`
          : "Assign staff & students",
      done: isNewSetupMode ? false : scopedSections.length > 0,
    },
  ];
  const completedSteps = setupSteps.filter((s) => s.done).length;
  const progressPercent =
    setupSteps.length > 0 ? Math.round((completedSteps / setupSteps.length) * 100) : 0;
  const activeStepIndex = setupSteps.findIndex((s) => s.tab === activeTab);
  const prevStep = activeStepIndex > 0 ? setupSteps[activeStepIndex - 1] : undefined;
  const nextStep = activeStepIndex >= 0 ? setupSteps[activeStepIndex + 1] : undefined;

  // Smooth animated bar width and completion percentage (starts at 0% on first mount only)
  const [animatedPercent, setAnimatedPercent] = useState(0);
  const [displayPercent, setDisplayPercent] = useState(0);
  const prevPercentRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setAnimatedPercent(progressPercent);
      setDisplayPercent(progressPercent);
      prevPercentRef.current = progressPercent;
      return;
    }

    const barRaf = window.requestAnimationFrame(() => {
      setAnimatedPercent(progressPercent);
    });

    const start = prevPercentRef.current;
    const target = progressPercent;
    prevPercentRef.current = target;

    if (start === target) {
      return () => window.cancelAnimationFrame(barRaf);
    }

    const durationMs = 550;
    const startTime = performance.now();
    let countRaf = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - (1 - elapsed) ** 3;
      setDisplayPercent(Math.round(start + (target - start) * eased));
      if (elapsed < 1) {
        countRaf = window.requestAnimationFrame(tick);
      }
    };

    countRaf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(barRaf);
      window.cancelAnimationFrame(countRaf);
    };
  }, [progressPercent]);

  return (
    <div className="space-y-6 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Academic Management
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {isDeptHead
              ? "Manage your department's courses, sections, and student/instructor rosters."
              : "Manage campuses, academic structures, departments, programs, courses, sections, rosters, and terms."}
          </p>
        </div>

        {!isDeptHead && (campusFilter !== "ALL" || divisionFilter !== "ALL" || searchQuery) ? (
          <button
            type="button"
            onClick={() => {
              setCampusFilter("ALL");
              setDivisionFilter("ALL");
              setSearchQuery("");
              setSortBy("PROGRAM");
            }}
            className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            Reset filters
          </button>
        ) : null}
      </div>

      {/* Unified Campus / Program / Sort / Search Toolbar */}
      {!isDeptHead ? (
        <div className="space-y-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-3.5 shadow-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            {/* Search */}
            <div className="relative lg:col-span-4">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search academic records"
                placeholder="Search departments, programs, courses..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--text-primary)] shadow-2xs outline-none transition-all placeholder:text-[var(--text-muted)] focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15"
              />
            </div>

            {/* Campus Dropdown */}
            <div className="relative lg:col-span-3">
              <MapPin
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--brand-primary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by campus"
                value={campusFilter}
                onChange={(e) => {
                  setCampusFilter(e.target.value);
                  setDivisionFilter("ALL");
                }}
                className="h-10 w-full appearance-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-9 text-sm font-medium text-[var(--text-primary)] shadow-2xs outline-none transition-all hover:border-[var(--brand-primary)]/50 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15"
              >
                {campuses.length > 1 ? <option value="ALL">All Campuses</option> : null}
                {campuses.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </div>

            {/* Program / Structure Dropdown */}
            <div className="relative lg:col-span-2">
              <GraduationCap
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--brand-primary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by program"
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                className="h-10 w-full appearance-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-9 text-sm font-medium text-[var(--text-primary)] shadow-2xs outline-none transition-all hover:border-[var(--brand-primary)]/50 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15"
              >
                {availableDivisionsForCampus.length > 1 ? (
                  <option value="ALL">All Programs</option>
                ) : null}
                {availableDivisionsForCampus.map((div) => (
                  <option key={div.id} value={div.id}>
                    {div.shortName}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </div>

            {/* Sort By Dropdown */}
            <div className="relative lg:col-span-3">
              <ArrowUpDown
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <select
                aria-label="Sort by"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | "PROGRAM"
                      | "NAME_ASC"
                      | "NAME_DESC"
                      | "CAMPUS"
                      | "COURSES_DESC"
                      | "USERS_DESC",
                  )
                }
                className="h-10 w-full appearance-none rounded-[9px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-9 pr-9 text-sm font-medium text-[var(--text-primary)] shadow-2xs outline-none transition-all hover:border-[var(--brand-primary)]/50 focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--brand-primary)]/15"
              >
                <option value="PROGRAM">Sort: Program (Degree / TVET)</option>
                <option value="NAME_ASC">Sort: Name (A → Z)</option>
                <option value="NAME_DESC">Sort: Name (Z → A)</option>
                <option value="CAMPUS">Sort: Campus</option>
                <option value="COURSES_DESC">Sort: Most Courses</option>
                <option value="USERS_DESC">Sort: Most Users</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </div>
          </div>

          {isSuperadmin && selectedCampus ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Enabled structures at{" "}
                <strong className="text-[var(--text-primary)]">{selectedCampus.name}</strong>:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {divisions.map((div) => {
                  const offering = selectedCampus.structureOfferings.find(
                    (o) => o.divisionId === div.id,
                  );
                  const enabled = offering
                    ? offering.isEnabled
                    : selectedCampus.divisionId === div.id;
                  const key = `${selectedCampus.id}:${div.id}`;
                  return (
                    <button
                      key={div.id}
                      type="button"
                      disabled={togglingStructure === key}
                      onClick={() =>
                        void toggleCampusStructure(selectedCampus.id, div.id, !enabled)
                      }
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                        enabled
                          ? "border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--brand-primary)]/40 hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {enabled ? "✓ " : "+ "}
                      {div.shortName}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Program Selection Step (before Setup Progress) */}
      {!isDeptHead && !setupStarted ? (
        <section
          aria-label="Select an active program"
          className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Select an Active Program
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Choose a program below to start its 5-step guided academic setup.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startNewProgramSetup}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
              >
                <span aria-hidden="true">+</span>
                <span>New Program</span>
              </button>
              {selectedDeptId ? (
                <button
                  type="button"
                  onClick={() => startGuidedSetup(selectedDeptId)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95"
                >
                  <span>Continue</span>
                  <span aria-hidden="true">→</span>
                </button>
              ) : null}
            </div>
          </div>

          {scopedDepartments.length > 0 ? (
            <div className="overflow-x-auto rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="py-2.5 pl-4 pr-3">Name</th>
                    <th className="py-2.5 pr-3">Program</th>
                    <th className="py-2.5 pr-3">Campus</th>
                    <th className="py-2.5 pr-3">Courses</th>
                    <th className="py-2.5 pr-3">Users</th>
                    <th className="py-2.5 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {scopedDepartments.map((d) => {
                    const isSelected = selectedDeptId === d.id;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedDeptId(d.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[var(--brand-primary-soft)]/70"
                            : "hover:bg-[var(--bg-muted)]/50"
                        }`}
                      >
                        <td className="py-3 pl-4 pr-3">
                          <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                            <span
                              className="inline-block h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: d.colorHex }}
                            />
                            {d.name}
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          {d.division ? (
                            <Badge tone={d.division.code === "DEGREE" ? "info" : "neutral"}>
                              {d.division.shortName}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3 pr-3 text-xs text-[var(--text-secondary)]">
                          {d.campus?.name ?? "—"}
                        </td>
                        <td className="py-3 pr-3 tabular-nums">{d._count.courses}</td>
                        <td className="py-3 pr-3 tabular-nums">{d._count.users}</td>
                        <td className="py-3 pr-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDeptId(d.id);
                            }}
                            className={`rounded-[7px] border px-3 py-1 text-xs font-semibold transition-colors ${
                              isSelected
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                            }`}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No active programs found yet.
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Create your first department/program to begin the guided academic setup.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSetupStarted(true);
                  setActiveTab("departments");
                }}
                className="mt-4 inline-flex h-9 items-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:opacity-95"
              >
                Create first program
              </button>
            </div>
          )}
        </section>
      ) : null}

      {/* Selected Program Context Banner */}
      {!isDeptHead && setupStarted && selectedDept ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--brand-primary)]/30 bg-[var(--brand-primary-soft)]/50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: selectedDept.colorHex }}
            />
            <span className="font-semibold text-[var(--text-primary)]">
              Academic Setup: {selectedDept.name}
            </span>
            {selectedDept.division ? (
              <Badge tone={selectedDept.division.code === "DEGREE" ? "info" : "neutral"}>
                {selectedDept.division.shortName}
              </Badge>
            ) : null}
            {selectedDept.campus ? (
              <span className="text-xs text-[var(--text-secondary)]">
                {selectedDept.campus.name}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={switchProgramContext}
            className="rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
          >
            Switch program
          </button>
        </div>
      ) : null}

      {/* Guided Setup Progress (SUPERADMIN / ADMIN) */}
      {!isDeptHead && setupStarted ? (
        <section
          aria-label="Academic setup progress"
          className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 p-4 sm:p-5"
        >
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Setup Progress — {completedSteps} of {setupSteps.length} Complete
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums transition-colors duration-300 ${
                  progressPercent === 100
                    ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                    : "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                }`}
              >
                {displayPercent}%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {prevStep ? (
                <button
                  type="button"
                  onClick={() => switchTab(prevStep.tab)}
                  className="inline-flex h-8 items-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  ← Step {prevStep.step}: {prevStep.title}
                </button>
              ) : null}
              {nextStep ? (
                <button
                  type="button"
                  onClick={() => switchTab(nextStep.tab)}
                  className="inline-flex h-8 items-center rounded-[7px] border border-[var(--brand-primary)]/30 bg-[var(--brand-primary-soft)] px-2.5 text-xs font-semibold text-[var(--brand-primary)] transition-colors hover:bg-[var(--brand-primary)] hover:text-white"
                >
                  Next: Step {nextStep.step} ({nextStep.title}) →
                </button>
              ) : null}
            </div>
          </div>

          {/* Slim Progress Bar */}
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)] ring-1 ring-[var(--border-subtle)]"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Setup completion progress"
          >
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out motion-reduce:transition-none ${
                progressPercent === 100 ? "bg-[var(--status-success)]" : "bg-[var(--brand-primary)]"
              }`}
              style={{ width: `${animatedPercent}%` }}
            />
          </div>

          {/* 5-Step Responsive Navigation */}
          <ol
            aria-label="Academic setup steps"
            className="flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-5"
          >
            {setupSteps.map((item) => {
              const isCurrent = activeTab === item.tab;
              return (
                <li key={item.tab} className="min-w-[180px] flex-1 sm:min-w-0">
                  <button
                    type="button"
                    onClick={() => switchTab(item.tab)}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`group flex h-full w-full items-center gap-3 rounded-[10px] border px-3.5 py-3 text-left transition-all ${
                      isCurrent
                        ? "border-[var(--brand-primary)] bg-[var(--bg-surface)] shadow-sm ring-2 ring-[var(--brand-primary)]/15"
                        : item.done
                          ? "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--status-success)]/40 hover:shadow-xs"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {item.done ? (
                      <span className="wpcsc-check-pop flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--status-success-bg)] text-[var(--status-success)]">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                    ) : (
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors duration-300 ${
                          isCurrent
                            ? "bg-[var(--brand-primary)] text-white"
                            : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {item.step}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-xs font-semibold ${
                          isCurrent ? "text-[var(--brand-primary)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {item.step}. {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-[var(--text-muted)]">
                        {item.hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ) : isDeptHead ? (
        <section
          aria-label="Department academic workspace"
          className="space-y-4 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-muted)]/35 p-4 sm:p-5"
        >
          {/* Headed Department Context Strip */}
          {departments.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--brand-primary)]/25 bg-[var(--brand-primary-soft)]/45 px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Building2 className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                <span className="font-semibold text-[var(--text-primary)]">
                  {departments.map((d) => d.name).join(", ")}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {departments[0]?.division ? (
                  <Badge tone="info">{departments[0].division.shortName}</Badge>
                ) : null}
                {departments[0]?.campus ? (
                  <Badge tone="neutral">{departments[0].campus.name}</Badge>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* 3-Card KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                <Library className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">Department courses</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {courses.length}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--status-info-bg)] text-[var(--status-info)]">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">Active sections</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {sections.length}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--status-success-bg)] text-[var(--status-success)]">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">Enrolled students</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {sections.reduce((sum, s) => sum + s._count.enrollments, 0)}
                </p>
              </div>
            </div>
          </div>

          {/* Upgraded Card-Style Section Tabs */}
          <nav aria-label="Academic sections" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {allowedTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const desc =
                tab.id === "courses"
                  ? "Create, edit, and manage courses for your department."
                  : "Manage class sections, instructors, and student rosters.";
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center justify-between gap-3 rounded-[10px] border p-4 text-left transition-all ${
                    active
                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary-soft)]/50 shadow-xs ring-1 ring-[var(--brand-primary)]/20"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--brand-primary)]/40 hover:bg-[var(--bg-muted)]/40"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] ${
                        active
                          ? "bg-[var(--brand-primary)] text-white"
                          : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          active ? "text-[var(--brand-primary)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {tab.label}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">{desc}</p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums ${
                      active
                        ? "bg-[var(--brand-primary)] text-white"
                        : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </section>
      ) : null}

      {isDeptHead || setupStarted ? (
        <div key={activeTab} className="wpcsc-step-fade-in">
          {/* DEPARTMENTS */}
          {activeTab === "departments" && !isDeptHead ? (
            <div className="space-y-5">
              <CreateDepartmentForm
                key={`dept-${campusFilter}-${divisionFilter}`}
                divisions={scopedDivisions}
                campuses={scopedCampuses.map((c) => ({ id: c.id, code: c.code, name: c.name }))}
                existingDepartments={departments.map((d) => ({
                  name: d.name,
                  colorHex: d.colorHex,
                  campusId: d.campusId,
                  divisionId: d.divisionId,
                }))}
                defaultCampusId={selectedCampus?.id ?? ""}
                defaultDivisionId={activeDivision?.id ?? ""}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Program</th>
                      <th className="py-2 pr-4">Campus</th>
                      <th className="py-2 pr-4">Courses</th>
                      <th className="py-2 pr-4">Users</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {scopedDepartments.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5 pr-4">
                          <span className="inline-flex items-center gap-2 font-medium">
                            <span
                              className="inline-block h-3 w-3 rounded-full"
                              style={{ backgroundColor: d.colorHex }}
                            />
                            {d.name}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4">
                          {d.division ? (
                            <Badge tone={d.division.code === "DEGREE" ? "info" : "neutral"}>
                              {d.division.shortName}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {d.campus?.name ?? "—"}
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">{d._count.courses}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{d._count.users}</td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <EditDepartmentButton
                              department={{ id: d.id, name: d.name, colorHex: d.colorHex }}
                            />
                            <ArchiveButton
                              endpoint={`/api/v1/departments/${d.id}`}
                              label={`Archive ${d.name}`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {scopedDepartments.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-8 text-center text-sm text-[var(--text-muted)]"
                        >
                          No departments in this program yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* PROGRAMS */}
          {activeTab === "programs" && !isDeptHead ? (
            <div className="space-y-5">
              <CreateProgramForm
                key={`prog-${campusFilter}-${divisionFilter}-${activeDeptIdForScope ?? "all"}`}
                departments={scopedDepartments.map((d) => ({
                  id: d.id,
                  code: d.code,
                  name: d.name,
                }))}
                programLabel={programLabel}
                levelLabel={levelLabel}
                isDegree={isDegreeContext}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[580px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">Department / {programLabel}</th>
                      <th className="py-2 pr-4">Campus</th>
                      <th className="py-2 pr-4">{levelLabel}s</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {scopedPrograms.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs">{p.code}</td>
                        <td className="py-2.5 pr-4">
                          <div className="font-medium text-[var(--text-primary)]">
                            {p.department.name}
                          </div>
                          {p.name.trim().toLowerCase() !==
                          p.department.name.trim().toLowerCase() ? (
                            <div className="text-xs text-[var(--text-secondary)]">{p.name}</div>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {p.campus?.name ?? "—"}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {p.levels.length > 0
                            ? `${p.levels[0]?.name} – ${p.levels[p.levels.length - 1]?.name}`
                            : "—"}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <EditProgramButton program={{ id: p.id, code: p.code, name: p.name }} />
                            <ArchiveButton
                              endpoint={`/api/v1/programs/${p.id}`}
                              label={`Delete ${p.name}`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {scopedPrograms.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 text-center text-sm text-[var(--text-muted)]"
                        >
                          No {programLabel.toLowerCase()}s added yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* COURSES */}
          {activeTab === "courses" ? (
            <div className="space-y-5">
              <CreateCourseForm
                departments={scopedDepartments.map((d) => ({
                  id: d.id,
                  code: d.code,
                  name: d.name,
                }))}
                studyPrograms={scopedPrograms.map((p) => ({
                  code: p.code,
                  name: p.name,
                  departmentId: p.departmentId,
                }))}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">Title</th>
                      <th className="py-2 pr-4">Department</th>
                      <th className="py-2 pr-4">Campus</th>
                      <th className="py-2 pr-4">Credits</th>
                      <th className="py-2 pr-4">Sections</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {scopedCourses.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs">{c.code}</td>
                        <td className="py-2.5 pr-4 font-medium">{c.title}</td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {c.department.name}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {c.campus?.name ?? "—"}
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">{c.creditHours}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{c._count.sections}</td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <EditCourseButton
                              course={{
                                id: c.id,
                                code: c.code,
                                title: c.title,
                                creditHours: c.creditHours,
                              }}
                            />
                            <ArchiveButton
                              endpoint={`/api/v1/courses/${c.id}`}
                              label={`Archive ${c.title}`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {scopedCourses.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-8 text-center text-sm text-[var(--text-muted)]"
                        >
                          No courses added yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* SECTIONS & ROSTER */}
          {activeTab === "sections" ? (
            <div className="space-y-5">
              {terms.length === 0 ? (
                <p className="rounded-[8px] border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  Add an academic term in the <strong>Terms</strong> tab before creating sections.
                </p>
              ) : null}
              <CreateSectionForm
                key={`sec-${campusFilter}-${divisionFilter}-${activeDeptIdForScope ?? "all"}`}
                courses={scopedCourses.map((c) => ({
                  id: c.id,
                  code: c.code,
                  title: c.title,
                  programId: c.programId,
                }))}
                terms={scopedTerms.map((t) => ({ id: t.id, code: t.code, name: t.name }))}
                levels={levels}
                levelLabel={levelLabel}
                termLabel={termLabel}
              />
              <SectionRosterPanel
                sections={scopedSections.map((s) => ({
                  id: s.id,
                  courseId: s.courseId,
                  label: `${s.course.code} — ${s.code} (${s.term.code})`,
                }))}
                courses={scopedCourses.map((c) => ({
                  id: c.id,
                  code: c.code,
                  title: c.title,
                  departmentId: c.departmentId,
                }))}
                departments={scopedDepartments.map((d) => ({
                  id: d.id,
                  name: d.name,
                  divisionId: d.divisionId,
                }))}
                programs={scopedPrograms.map((p) => ({
                  id: p.id,
                  name: p.name,
                  departmentId: p.departmentId,
                  divisionId: p.divisionId,
                }))}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Course</th>
                      <th className="py-2 pr-4">Campus</th>
                      <th className="py-2 pr-4">{levelLabel}</th>
                      <th className="py-2 pr-4">{termLabel}</th>
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Students</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {scopedSections.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-4 font-medium">
                          {s.course.code} — {s.course.title}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {s.course.campus?.name ?? "—"}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {s.level?.name ?? "—"}
                        </td>
                        <td className="py-2.5 pr-4 text-xs">{s.term.code}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs">{s.code}</td>
                        <td className="py-2.5 pr-4">{s.name}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{s._count.enrollments}</td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <EditSectionButton
                              section={{
                                id: s.id,
                                code: s.code,
                                name: s.name,
                                courseLabel: `${s.course.code} — ${s.course.title}`,
                              }}
                            />
                            <ArchiveButton
                              endpoint={`/api/v1/sections/${s.id}`}
                              label={`Delete ${s.course.code} ${s.code}`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {scopedSections.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-8 text-center text-sm text-[var(--text-muted)]"
                        >
                          No sections added yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* TERMS */}
          {activeTab === "terms" && !isDeptHead ? (
            <div className="space-y-5">
              <CreateTermForm
                key={`term-${campusFilter}-${divisionFilter}`}
                defaultCampusId={selectedCampus?.id ?? ""}
                defaultDivisionId={activeDivision?.id ?? ""}
                termLabel={termLabel}
                isDegree={isDegreeContext}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Campus / Structure</th>
                      <th className="py-2 pr-4">Dates</th>
                      <th className="py-2 pr-4">Current</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {scopedTerms.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs">{t.code}</td>
                        <td className="py-2.5 pr-4 font-medium">
                          {t.name}
                          {t.academicYear ? (
                            <span className="ml-2 text-xs text-[var(--text-muted)]">
                              ({t.academicYear}
                              {t.semesterNumber ? ` · Sem ${t.semesterNumber}` : ""})
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {t.campus?.name ?? "All Campuses"}
                          {t.division ? ` · ${t.division.shortName}` : ""}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                          {t.startDate.slice(0, 10)} → {t.endDate.slice(0, 10)}
                        </td>
                        <td className="py-2.5 pr-4">
                          {t.isCurrent ? <Badge tone="success">Current</Badge> : "—"}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <EditTermButton
                              term={{
                                id: t.id,
                                code: t.code,
                                name: t.name,
                                startDate: t.startDate,
                                endDate: t.endDate,
                                isCurrent: t.isCurrent,
                              }}
                            />
                            <ArchiveButton
                              endpoint={`/api/v1/terms/${t.id}`}
                              label={`Delete ${t.name}`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {scopedTerms.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-8 text-center text-sm text-[var(--text-muted)]"
                        >
                          No academic terms added yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Bottom Sequential Navigation & Completion Summary */}
      {!isDeptHead && setupStarted ? (
        <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
          {progressPercent === 100 && activeTab === "sections" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-4 py-3.5">
              <div className="flex items-center gap-2.5 text-sm">
                <CheckCircle2
                  className="wpcsc-check-pop h-5 w-5 shrink-0 text-[var(--status-success)]"
                  aria-hidden="true"
                />
                <span className="font-semibold text-[var(--status-success)]">
                  Setup Complete{selectedDept ? ` for ${selectedDept.name}` : ""}! All 5 steps are
                  configured.
                </span>
              </div>
              <button
                type="button"
                onClick={switchProgramContext}
                className="rounded-[7px] border border-[var(--status-success)]/40 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--status-success)] hover:bg-[var(--bg-muted)]"
              >
                Select another program
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {prevStep ? (
              <button
                type="button"
                onClick={() => switchTab(prevStep.tab)}
                className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                ← Previous: {prevStep.title}
              </button>
            ) : (
              <span />
            )}
            {nextStep ? (
              <button
                type="button"
                onClick={() => switchTab(nextStep.tab)}
                className="inline-flex h-9 items-center rounded-[8px] bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:opacity-95"
              >
                Continue to {nextStep.title} →
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
