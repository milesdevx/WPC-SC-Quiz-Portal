import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllExamSessionStorage,
  clearExamSessionState,
  mergeNewerAnswers,
  readCachedPages,
  readSavedExamDrafts,
  readSavedExamPosition,
  removeSavedExamDraft,
  writeCachedPage,
  writeSavedExamDraft,
  writeSavedExamPosition,
} from "@/lib/exam-page-cache";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const ATTEMPT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ATTEMPT_ID = "33333333-3333-4333-8333-333333333333";

describe("Exam page reload session persistence", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { sessionStorage: createMemoryStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves and restores current question position clamped to exam bounds", () => {
    expect(readSavedExamPosition(ATTEMPT_ID, 25)).toBeNull();

    writeSavedExamPosition(ATTEMPT_ID, 14, false);
    expect(readSavedExamPosition(ATTEMPT_ID, 25)).toEqual({
      currentIndex: 14,
      showSummary: false,
    });

    // Clamps safely if question count shrinks
    expect(readSavedExamPosition(ATTEMPT_ID, 10)).toEqual({
      currentIndex: 9,
      showSummary: false,
    });

    writeSavedExamPosition(ATTEMPT_ID, 24, true);
    expect(readSavedExamPosition(ATTEMPT_ID, 25)).toEqual({
      currentIndex: 24,
      showSummary: true,
    });
  });

  it("ignores corrupt position data in sessionStorage", () => {
    window.sessionStorage.setItem(`wptc_exam_pos_${ATTEMPT_ID}`, "{not-json");
    expect(readSavedExamPosition(ATTEMPT_ID, 25)).toBeNull();

    window.sessionStorage.setItem(
      `wptc_exam_pos_${ATTEMPT_ID}`,
      JSON.stringify({ currentIndex: -3, showSummary: false }),
    );
    expect(readSavedExamPosition(ATTEMPT_ID, 25)).toBeNull();
  });

  it("persists local drafts without letting stale revisions overwrite newer drafts", () => {
    writeSavedExamDraft(ATTEMPT_ID, "q-1", {
      answerJson: "draft v2",
      isFlagged: false,
      revision: 2,
    });
    writeSavedExamDraft(ATTEMPT_ID, "q-1", {
      answerJson: "stale v1",
      isFlagged: true,
      revision: 1,
    });

    expect(readSavedExamDrafts(ATTEMPT_ID)["q-1"]).toEqual({
      answerJson: "draft v2",
      isFlagged: false,
      revision: 2,
    });

    // Removing with maxRevision < existing keeps newer local revision intact
    removeSavedExamDraft(ATTEMPT_ID, "q-1", 1);
    expect(readSavedExamDrafts(ATTEMPT_ID)["q-1"]?.revision).toBe(2);

    // Removing with maxRevision >= existing clears it
    removeSavedExamDraft(ATTEMPT_ID, "q-1", 2);
    expect(readSavedExamDrafts(ATTEMPT_ID)).toEqual({});
  });

  it("merges only newer local revisions on top of server answers", () => {
    const serverAnswers = {
      "q-1": { answerJson: "server v3", isFlagged: false, revision: 3 },
      "q-2": { answerJson: "server v1", isFlagged: false, revision: 1 },
    };
    const localDrafts = {
      "q-1": { answerJson: "local v2", isFlagged: true, revision: 2 },
      "q-2": { answerJson: "local v2", isFlagged: true, revision: 2 },
      "q-3": { answerJson: "local v1", isFlagged: false, revision: 1 },
    };

    const { merged, toSync } = mergeNewerAnswers(serverAnswers, localDrafts);

    expect(merged["q-1"]).toEqual(serverAnswers["q-1"]);
    expect(merged["q-2"]).toEqual(localDrafts["q-2"]);
    expect(merged["q-3"]).toEqual(localDrafts["q-3"]);
    expect(toSync.map(([id]) => id)).toEqual(["q-2", "q-3"]);
  });

  it("clears per-attempt state on submit and all exam keys on logout", () => {
    const cache = new Map();
    writeCachedPage(ATTEMPT_ID, cache, 0, []);
    writeSavedExamPosition(ATTEMPT_ID, 3, false);
    writeSavedExamDraft(ATTEMPT_ID, "q-1", { answerJson: "a", isFlagged: false, revision: 1 });

    writeSavedExamPosition(OTHER_ATTEMPT_ID, 7, false);
    window.sessionStorage.setItem("unrelated_key", "keep-me");

    clearExamSessionState(ATTEMPT_ID);
    expect(readCachedPages(ATTEMPT_ID).size).toBe(0);
    expect(readSavedExamPosition(ATTEMPT_ID, 10)).toBeNull();
    expect(readSavedExamDrafts(ATTEMPT_ID)).toEqual({});
    expect(readSavedExamPosition(OTHER_ATTEMPT_ID, 10)).toEqual({
      currentIndex: 7,
      showSummary: false,
    });

    clearAllExamSessionStorage();
    expect(readSavedExamPosition(OTHER_ATTEMPT_ID, 10)).toBeNull();
    expect(window.sessionStorage.getItem("unrelated_key")).toBe("keep-me");
  });
});
