import { check, sleep } from "k6";
import http from "k6/http";
import { Counter, Trend } from "k6/metrics";

/**
 * WPTC-SC Quiz Portal — 500-student exam load test.
 * Each VU maps to a distinct seeded account (`LOAD_STU_0001`..`LOAD_STU_0500`)
 * and runs EXACTLY ONCE (`per-vu-iterations`, `iterations: 1`).
 *
 * Scenarios (select via `-e SCENARIO=burst` or `-e SCENARIO=spread`):
 *   - burst:  all 500 VUs start at once (worst-case exam bell ring)
 *   - spread: 500 VUs staggered over 2 minutes with thinking time between answers
 *
 * Example:
 *   k6 run -e SCENARIO=burst  -e BASE_URL=http://127.0.0.1:3100 -e QUIZ_ID=<uuid> -e ACCESS_CODE=LOAD2026 tests/load/exam-500.k6.js
 *   k6 run -e SCENARIO=spread -e BASE_URL=http://127.0.0.1:3100 -e QUIZ_ID=<uuid> -e ACCESS_CODE=LOAD2026 tests/load/exam-500.k6.js
 */

const SCENARIO = __ENV.SCENARIO || "burst";

const loginDuration = new Trend("login_duration_ms", true);
const startDuration = new Trend("start_attempt_duration_ms", true);
const saveDuration = new Trend("save_answer_duration_ms", true);
const submitDuration = new Trend("submit_duration_ms", true);

const fail401 = new Counter("http_fail_401");
const fail403 = new Counter("http_fail_403");
const fail429 = new Counter("http_fail_429");
const fail500 = new Counter("http_fail_500");
const failOther = new Counter("http_fail_other");

function recordFailure(status) {
  if (status === 401) fail401.add(1);
  else if (status === 403) fail403.add(1);
  else if (status === 429) fail429.add(1);
  else if (status >= 500) fail500.add(1);
  else failOther.add(1);
}

export const options = {
  scenarios: {
    exam_run: {
      executor: "per-vu-iterations",
      vus: 500,
      iterations: 1,
      maxDuration: "5m",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    // Do NOT raise the 500 ms target for save_answer.
    save_answer_duration_ms: ["p(95)<500"],
    "http_req_duration{endpoint:save_answer}": ["p(95)<500"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3100";
const QUIZ_ID = __ENV.QUIZ_ID || "";
const ACCESS_CODE = __ENV.ACCESS_CODE || "LOAD2026";
const STUDENT_PREFIX = __ENV.STUDENT_PREFIX || "LOAD_STU_";
const STUDENT_PASSWORD = __ENV.STUDENT_PASSWORD || "LoadTestPass2026";

export default function () {
  // Spread arrivals evenly over 120s when running the `spread` scenario.
  if (SCENARIO === "spread") {
    sleep((__VU / 500) * 120);
  }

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
  loginDuration.add(loginRes.timings.duration);
  if (!check(loginRes, { "login 200": (r) => r.status === 200 })) {
    recordFailure(loginRes.status);
    return;
  }

  if (!QUIZ_ID) {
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
  startDuration.add(startRes.timings.duration);
  if (!check(startRes, { "start 200/201": (r) => r.status === 200 || r.status === 201 })) {
    recordFailure(startRes.status);
    return;
  }
  const attemptId = startRes.json("attemptId");

  // 3. Fetch exam payload & verify no answer leakage
  const getRes = http.get(`${BASE_URL}/api/v1/attempts/${attemptId}`, {
    tags: { endpoint: "get_attempt" },
  });
  if (!check(getRes, { "get 200": (r) => r.status === 200 })) {
    recordFailure(getRes.status);
    return;
  }
  check(getRes, {
    "no isCorrect leaked": (r) => !String(r.body).includes("isCorrect"),
    "no explanation leaked": (r) => !String(r.body).includes("explanation"),
  });

  // 4. Autosave 3 answers with incrementing revision numbers
  const questions = getRes.json("questions") || [];
  for (let i = 0; i < Math.min(questions.length, 3); i++) {
    const q = questions[i];
    if (SCENARIO === "spread") {
      sleep(2 + Math.random() * 4); // realistic thinking time
    } else {
      sleep(0.25);
    }
    const saveRes = http.put(
      `${BASE_URL}/api/v1/attempts/${attemptId}/answers/${q.questionId}`,
      JSON.stringify({ answerJson: "A", revision: i + 1 }),
      {
        headers: { "Content-Type": "application/json" },
        tags: { endpoint: "save_answer" },
      },
    );
    saveDuration.add(saveRes.timings.duration);
    if (!check(saveRes, { "save 200": (r) => r.status === 200 })) {
      recordFailure(saveRes.status);
    }
  }

  // 5. Submit attempt (explicit confirmation required before deadline)
  const submitRes = http.post(
    `${BASE_URL}/api/v1/attempts/${attemptId}/submit`,
    JSON.stringify({ mode: "manual", confirmed: true }),
    {
      headers: { "Content-Type": "application/json" },
      tags: { endpoint: "submit" },
    },
  );
  submitDuration.add(submitRes.timings.duration);
  if (!check(submitRes, { "submit 200": (r) => r.status === 200 })) {
    recordFailure(submitRes.status);
  }
}
