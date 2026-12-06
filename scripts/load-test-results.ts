import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { config } from "dotenv";

import { issueToken } from "../packages/contracts/src/auth.js";
import { createDatabase } from "../services/publication/src/db/client.js";

config();

const EXAM_ID = "11111111-1111-4111-8111-111111111111";

const API = process.env.LOAD_TEST_API ??
  "http://127.0.0.1:3004/api";

const REQUESTS = Number(
  process.env.LOAD_TEST_REQUESTS ?? 1000,
);

const CONCURRENCY = Number(
  process.env.LOAD_TEST_CONCURRENCY ?? 50,
);

assert.ok(Number.isSafeInteger(REQUESTS) && REQUESTS > 0);
assert.ok(Number.isSafeInteger(CONCURRENCY) && CONCURRENCY > 0);

const db = createDatabase();

async function main() {
  const records = await db.pool.query(
    `SELECT c.candidate_id,
            c.raw_marks,
            c.normalised_marks,
            r.revision_number
     FROM publication_heads h
     JOIN result_revisions r
       ON r.id=h.active_revision_id
     JOIN candidate_results c
       ON c.revision_id=r.id
     WHERE h.exam_id=$1
     AND r.status='PUBLISHED'
     ORDER BY c.candidate_id`,
    [EXAM_ID],
  );

  assert.ok(
    records.rows.length > 0,
    "No published results available",
  );

  const candidates = records.rows.map((row) => ({
    ...row,
    token: issueToken({
      sub: row.candidate_id,
      role: "CANDIDATE",
    }),
  }));

  console.log("=== RESULT LOOKUP LOAD TEST ===");

  console.log({
    requests: REQUESTS,
    concurrency: CONCURRENCY,
    uniqueCandidates: candidates.length,
  });

  let cursor = 0;
  let successful = 0;
  let failed = 0;

  const latencies: number[] = [];
  const statuses: Record<string, number> = {};
  const errors: Record<string, number> = {};

  async function worker() {
    while (true) {
      const index = cursor++;

      if (index >= REQUESTS) return;

      const candidate =
        candidates[index % candidates.length]!;

      const start = performance.now();

      try {
        const response = await fetch(
          `${API}/results/${EXAM_ID}`,
          {
            headers: {
              Authorization: `Bearer ${candidate.token}`,
            },
            signal: AbortSignal.timeout(10000),
          },
        );

        const status = String(response.status);

        statuses[status] =
          (statuses[status] ?? 0) + 1;

        if (!response.ok) {
          await response.text();
          throw new Error(`HTTP ${status}`);
        }

        const result = await response.json();

        assert.equal(
          Number(result.raw_marks),
          Number(candidate.raw_marks),
        );

        assert.equal(
          Number(result.normalised_marks),
          Number(candidate.normalised_marks),
        );

        assert.equal(
          result.revision_number,
          candidate.revision_number,
        );

        successful++;
      } catch (error) {
        failed++;

        const message = error instanceof Error
          ? error.message
          : String(error);

        errors[message] =
          (errors[message] ?? 0) + 1;
      } finally {
        latencies.push(performance.now() - start);
      }
    }
  }

  const start = performance.now();

  await Promise.all(
    Array.from(
      { length: CONCURRENCY },
      () => worker(),
    ),
  );

  const duration =
    (performance.now() - start) / 1000;

  latencies.sort((a, b) => a - b);

  function round(value: number) {
    return Number(value.toFixed(2));
  }

  function percentile(p: number) {
    const index = Math.max(
      0,
      Math.ceil(p * latencies.length) - 1,
    );

    return round(latencies[index]!);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    endpoint: `${API}/results/${EXAM_ID}`,
    totalRequests: REQUESTS,
    concurrency: CONCURRENCY,
    uniqueCandidates: candidates.length,
    successfulRequests: successful,
    failedRequests: failed,
    errorRatePercent: round(failed / REQUESTS * 100),
    durationSeconds: round(duration),
    requestsPerSecond: round(REQUESTS / duration),
    successfulRequestsPerSecond: round(successful / duration),
    averageLatencyMs: round(
      latencies.reduce((a, b) => a + b, 0) /
      latencies.length,
    ),
    p50LatencyMs: percentile(0.50),
    p95LatencyMs: percentile(0.95),
    p99LatencyMs: percentile(0.99),
    maxLatencyMs: percentile(1),
    httpStatusCounts: statuses,
    errors,
    status: failed === 0 ? "PASS" : "FAIL",
  };

  console.log(JSON.stringify(report, null, 2));

  await mkdir("generated/reports", {
    recursive: true,
  });

  const path =
    `generated/reports/load-test-c${CONCURRENCY}-n${REQUESTS}.json`;

  await writeFile(
    path,
    JSON.stringify(report, null, 2),
  );

  console.log(`Report saved: ${path}`);

  assert.equal(failed, 0);

  console.log("RESULT LOOKUP LOAD TEST: PASS");
}

main()
  .catch((error) => {
    console.error("LOAD TEST FAILED", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });
