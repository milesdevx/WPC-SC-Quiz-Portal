/**
 * IndexedDB offline answer queue for unreliable LAN/power exam environments.
 * - Keeps unsent answers locally while offline
 * - Removes each entry immediately once the server confirms sync
 * - Cleared completely on logout (shared computer lab safety)
 */

const DB_NAME = "wpcsc-exam-offline";
const STORE_NAME = "pending-answers";
const DB_VERSION = 1;

export interface PendingAnswerEntry {
  key: string; // `${attemptId}:${questionId}`
  attemptId: string;
  questionId: string;
  answerJson: unknown;
  isFlagged: boolean;
  revision: number;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function queuePendingAnswer(entry: Omit<PendingAnswerEntry, "key">): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const record: PendingAnswerEntry = {
    ...entry,
    key: `${entry.attemptId}:${entry.questionId}`,
  };
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

export async function removePendingAnswer(attemptId: string, questionId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const key = `${attemptId}:${questionId}`;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

export async function getPendingAnswersForAttempt(
  attemptId: string,
): Promise<PendingAnswerEntry[]> {
  const db = await openDb();
  if (!db) return [];
  const entries = await new Promise<PendingAnswerEntry[]>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = (req.result ?? []) as PendingAnswerEntry[];
      resolve(all.filter((e) => e.attemptId === attemptId));
    };
    req.onerror = () => resolve([]);
  });
  db.close();
  return entries;
}

export async function clearAllOfflineExamData(): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  await new Promise<void>((resolve) => {
    try {
      const req = window.indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
