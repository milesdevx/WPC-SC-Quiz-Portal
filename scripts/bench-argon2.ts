import { ARGON2_OPTIONS, hashPassword, verifyPassword } from "../src/lib/auth/password";

const COUNT = 500;
const CONCURRENCY = 16;

async function main() {
  console.log(
    `[bench] Argon2id params: m=${ARGON2_OPTIONS.memoryCost} KiB (${Math.round(ARGON2_OPTIONS.memoryCost / 1024)} MiB), t=${ARGON2_OPTIONS.timeCost}, p=${ARGON2_OPTIONS.parallelism}, concurrency=${CONCURRENCY}`,
  );

  const hashes = new Array<string>(COUNT);
  const hashStart = Date.now();
  for (let i = 0; i < COUNT; i += CONCURRENCY) {
    const end = Math.min(COUNT, i + CONCURRENCY);
    const jobs: Array<Promise<void>> = [];
    for (let j = i; j < end; j++) {
      jobs.push(
        hashPassword(`TempPass_${j}_2026`).then((h) => {
          hashes[j] = h;
        }),
      );
    }
    await Promise.all(jobs);
  }
  const hashMs = Date.now() - hashStart;
  console.log(
    `[bench] 500 hashes completed in ${hashMs}ms (${(hashMs / COUNT).toFixed(1)}ms avg wall time/user)`,
  );

  const verifyStart = Date.now();
  let okCount = 0;
  for (let i = 0; i < COUNT; i += CONCURRENCY) {
    const end = Math.min(COUNT, i + CONCURRENCY);
    const jobs: Array<Promise<boolean>> = [];
    for (let j = i; j < end; j++) {
      jobs.push(verifyPassword(hashes[j] ?? "", `TempPass_${j}_2026`));
    }
    const results = await Promise.all(jobs);
    okCount += results.filter(Boolean).length;
  }
  const verifyMs = Date.now() - verifyStart;
  console.log(
    `[bench] 500 logins (${okCount}/500 verified) completed in ${verifyMs}ms (${(verifyMs / COUNT).toFixed(1)}ms avg wall time/login)`,
  );
}

void main();
