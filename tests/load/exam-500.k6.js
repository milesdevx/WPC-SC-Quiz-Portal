import { check, sleep } from "k6";
import http from "k6/http";

/**
 * WPC-SC Quiz Portal — 500-student exam load test.
 * Uses 500 distinct student accounts (`LOAD_STU_0001`..`LOAD_STU_0500`) seeded ONLY
 * in a `_test` database via `scripts/seed-k6-test-db.ts`, including login and access code entry.
 *
 *   k6 run -e BASE_URL=http://127.0.0.1:3100 -e QUIZ_ID=<uuid> -e ACCESS_CODE=LOAD2026 tests/load/exam-500.k6.js
 */
export const options = {
  scenarios: {
    exam_burst: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "20s", target: 500 },
        { duration: "40s", target: 500 },
        { duration: "15s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:save_answer}": ["p(95)<500"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3100";
const QUIZ_ID = __ENV.QUIZ_ID || "";
const ACCESS_CODE = __ENV.ACCESS_CODE || "LOAD2026";
const STUDENT_PREFIX = __ENV.STUDENT_PREFIX || "LOAD_STU_";
const STUDENT_PASSWORD = __ENV.STUDENT_PASSWORD || "LoadTestPass2026";

export default function () {
  const vuId = String(__VU).padStart(4, "0");
  const identifier = `${STUDENT_PREFIX}${vuId}`;

  // 1. Login with distinct student account
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ identifier, password: STUDENT_PASSWORD }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { endpoint: "login" },
    },
  );
  if (!check(loginRes, { "login 200": (r) => r.status === 200 })) {
    sleep(1);
    return;
  }

  if (!QUIZ_ID) {
    sleep(1);
    return;
  }

  // 2. Start attempt with access code
  const startRes = http.post(
    `${BASE_URL}/api/v1/quizzes/${QUIZ_ID}/attempts`,
    JSON.stringify({ accessCode: ACCESS_CODE }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { endpoint: "start_attempt" },
    },
  );
  if (!check(startRes, { "start 200/201": (r) => r.status === 200 || r.status === 201 })) {
    return;
  }
  const attemptId = startRes.json("attemptId");

  // 3. Fetch exam payload & verify no answer leakage
  const getRes = http.get(`${BASE_URL}/api/v1/attempts/${attemptId}`, {
    tags: { endpoint: "get_attempt" },
  });
  check(getRes, {
    "get 200": (r) => r.status === 200,
    "no isCorrect leaked": (r) => !String(r.body).includes("isCorrect"),
    "no explanation leaked": (r) => !String(r.body).includes("explanation"),
  });

  // 4. Autosave answers with incrementing revision numbers
  const questions = getRes.json("questions") || [];
  for (let i = 0; i < Math.min(questions.length, 3); i++) {
    const q = questions[i];
    const saveRes = http.put(
      `${BASE_URL}/api/v1/attempts/${attemptId}/answers/${q.questionId}`,
      JSON.stringify({ answerJson: "A", revision: i + 1 }),
      {
        headers: { "Content-Type": "application/json" },
        tags: { endpoint: "save_answer" },
      },
    );
    check(saveRes, { "save 200": (r) => r.status === 200 });
    sleep(0.5);
  }

  // 5. Submit attempt
  const submitRes = http.post(`${BASE_URL}/api/v1/attempts/${attemptId}/submit`, null, {
    tags: { endpoint: "submit" },
  });
  check(submitRes, { "submit 200": (r) => r.status === 200 });
}
