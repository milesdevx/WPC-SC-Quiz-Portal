import type { StudentQuestionPayload } from "@/lib/exam-engine";

export interface PageSliceBounds {
  pageIndex: number;
  start: number;
  end: number;
  totalPages: number;
}

export function computePageSliceBounds(
  pageIndex: number,
  pageSize: number,
  totalQuestions: number,
): PageSliceBounds {
  const safeSize = Math.min(10, Math.max(1, Math.floor(pageSize || 1)));
  const safeTotal = Math.max(0, Math.floor(totalQuestions));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const clampedPage = Math.min(totalPages - 1, Math.max(0, Math.floor(pageIndex || 0)));
  const start = clampedPage * safeSize;
  const end = Math.min(safeTotal, start + safeSize);
  return { pageIndex: clampedPage, start, end, totalPages };
}

export function pageCacheStorageKey(attemptId: string): string {
  return `wptc_exam_pages_${attemptId}`;
}

export function readCachedPages(attemptId: string): Map<number, StudentQuestionPayload[]> {
  const map = new Map<number, StudentQuestionPayload[]>();
  if (typeof window === "undefined") return map;
  try {
    const raw = window.sessionStorage.getItem(pageCacheStorageKey(attemptId));
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, StudentQuestionPayload[]>;
    if (!parsed || typeof parsed !== "object") return map;
    for (const [k, list] of Object.entries(parsed)) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && Array.isArray(list)) {
        map.set(idx, list);
      }
    }
  } catch {
    // ignore storage quota / JSON errors
  }
  return map;
}

export function writeCachedPage(
  attemptId: string,
  cache: Map<number, StudentQuestionPayload[]>,
  pageIndex: number,
  questions: StudentQuestionPayload[],
): void {
  cache.set(pageIndex, questions);
  if (typeof window === "undefined") return;
  try {
    const serialized: Record<string, StudentQuestionPayload[]> = {};
    for (const [k, list] of cache.entries()) {
      serialized[String(k)] = list;
    }
    window.sessionStorage.setItem(pageCacheStorageKey(attemptId), JSON.stringify(serialized));
  } catch {
    // ignore storage quota errors; in-memory Map cache remains active
  }
}

export function clearCachedPages(attemptId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(pageCacheStorageKey(attemptId));
  } catch {
    // ignore storage errors
  }
}

export interface SavedExamPosition {
  currentIndex: number;
  showSummary: boolean;
}

export interface SavedExamDraft {
  answerJson: unknown;
  isFlagged: boolean;
  revision: number;
}

const EXAM_STORAGE_PREFIX = "wptc_exam_";

export function examPositionStorageKey(attemptId: string): string {
  return `${EXAM_STORAGE_PREFIX}pos_${attemptId}`;
}

export function examDraftsStorageKey(attemptId: string): string {
  return `${EXAM_STORAGE_PREFIX}drafts_${attemptId}`;
}

export function readSavedExamPosition(
  attemptId: string,
  totalQuestions: number,
): SavedExamPosition | null {
  if (typeof window === "undefined" || totalQuestions <= 0) return null;
  try {
    const raw = window.sessionStorage.getItem(examPositionStorageKey(attemptId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { currentIndex?: unknown; showSummary?: unknown };
    if (!parsed || typeof parsed !== "object") return null;
    const rawIdx = Number(parsed.currentIndex);
    if (!Number.isInteger(rawIdx) || rawIdx < 0) return null;
    return {
      currentIndex: Math.min(totalQuestions - 1, Math.max(0, rawIdx)),
      showSummary: parsed.showSummary === true,
    };
  } catch {
    return null;
  }
}

export function writeSavedExamPosition(
  attemptId: string,
  currentIndex: number,
  showSummary: boolean,
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      examPositionStorageKey(attemptId),
      JSON.stringify({
        currentIndex: Math.max(0, Math.floor(currentIndex)),
        showSummary,
        updatedAt: Date.now(),
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function readSavedExamDrafts(attemptId: string): Record<string, SavedExamDraft> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(examDraftsStorageKey(attemptId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const result: Record<string, SavedExamDraft> = {};
    for (const [questionId, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as { answerJson?: unknown; isFlagged?: unknown; revision?: unknown };
      const revision = Number(entry.revision);
      if (!Number.isInteger(revision) || revision < 1) continue;
      result[questionId] = {
        answerJson: entry.answerJson ?? null,
        isFlagged: entry.isFlagged === true,
        revision,
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function writeSavedExamDraft(
  attemptId: string,
  questionId: string,
  state: SavedExamDraft,
): void {
  if (typeof window === "undefined") return;
  try {
    const current = readSavedExamDrafts(attemptId);
    const existing = current[questionId];
    if (existing && existing.revision > state.revision) return;
    current[questionId] = {
      answerJson: state.answerJson,
      isFlagged: state.isFlagged,
      revision: state.revision,
    };
    window.sessionStorage.setItem(examDraftsStorageKey(attemptId), JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
}

export function removeSavedExamDraft(
  attemptId: string,
  questionId: string,
  maxRevision?: number,
): void {
  if (typeof window === "undefined") return;
  try {
    const current = readSavedExamDrafts(attemptId);
    const existing = current[questionId];
    if (!existing) return;
    if (maxRevision !== undefined && existing.revision > maxRevision) return;
    delete current[questionId];
    if (Object.keys(current).length === 0) {
      window.sessionStorage.removeItem(examDraftsStorageKey(attemptId));
    } else {
      window.sessionStorage.setItem(examDraftsStorageKey(attemptId), JSON.stringify(current));
    }
  } catch {
    // ignore storage errors
  }
}

export function mergeNewerAnswers(
  baseAnswers: Record<string, SavedExamDraft>,
  localDrafts: Record<string, SavedExamDraft>,
): { merged: Record<string, SavedExamDraft>; toSync: Array<[string, SavedExamDraft]> } {
  const merged: Record<string, SavedExamDraft> = { ...baseAnswers };
  const toSync: Array<[string, SavedExamDraft]> = [];

  for (const [questionId, draft] of Object.entries(localDrafts)) {
    const existing = merged[questionId];
    if (!existing || draft.revision > existing.revision) {
      merged[questionId] = draft;
      toSync.push([questionId, draft]);
    }
  }

  return { merged, toSync };
}

export function clearExamSessionState(attemptId: string): void {
  clearCachedPages(attemptId);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(examPositionStorageKey(attemptId));
    window.sessionStorage.removeItem(examDraftsStorageKey(attemptId));
  } catch {
    // ignore storage errors
  }
}

export function clearAllExamSessionStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(EXAM_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
