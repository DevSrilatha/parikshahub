import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { performance } from "node:perf_hooks";
import { config } from "dotenv";

import { createDatabase } from "../services/exam-operations/src/db/client.js";
import { planAdmitCards } from "../services/exam-operations/src/domain/admit-card-service.js";

config();

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const TOTAL = 20;
const CRASH_AFTER = 10;

const DIRECTORY = resolve(
  process.env.ADMIT_CARD_DIRECTORY ??
  "./generated/admit-cards",
);

const runId = randomUUID();
const candidateIds: string[] = [];

const db = createDatabase();

function startWorker(crashAfter: number) {
  return spawn(
    process.execPath,
    ["--import", "tsx", "scripts/admit-card-worker.ts"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        ADMIT_CARD_DIRECTORY: DIRECTORY,
        SIMULATE_WORKER_CRASH: "false",
        CRASH_AFTER_COMPLETED: String(crashAfter),
      },
      stdio: "inherit",
    },
  );
}

async function seed() {
  const client = await db.pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [EXAM_ID],
    );

    const outstanding = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM admit_card_jobs
       WHERE status <> 'COMPLETED'`,
    );

    assert.equal(
      outstanding.rows[0].count,
      0,
      "Stop existing workers and resolve old pending jobs first",
    );

    const available = await client.query(
      `SELECT s.id, c.district_id
       FROM seats s
       JOIN centres c ON c.id = s.centre_id
       WHERE s.exam_id = $1
       AND s.enabled = true
       AND c.status = 'ACTIVE'
       AND NOT EXISTS (
         SELECT 1 FROM allocations a
         WHERE a.seat_id = s.id
         AND a.status = 'ACTIVE'
       )
       ORDER BY s.id
       LIMIT $2`,
      [EXAM_ID, TOTAL],
    );

    assert.equal(available.rows.length, TOTAL);

    await client.query(
      `INSERT INTO allocation_runs
       (id, exam_id, input_hash, seed,
        algorithm_version, status,
        expected_candidates, allocated_candidates,
        completed_at)
       VALUES (
         $1,$2,$3,42,'v1','COMPLETED',
         $4,$4,now()
       )`,
      [runId, EXAM_ID, `scenario4-${runId}`, TOTAL],
    );

    for (let i = 0; i < TOTAL; i++) {
      const candidateId = randomUUID();
      const applicationId = randomUUID();
      const seat = available.rows[i];

      candidateIds.push(candidateId);

      const preferences = [...new Set([
        seat.district_id,
        "HYDERABAD",
        "MEDCHAL",
        "RANGAREDDY",
      ])].slice(0, 3);

      await client.query(
        `INSERT INTO eligible_candidates
         (candidate_id, application_id, exam_id,
          candidate_name, district_preferences,
          application_time,
          requires_accessible_seat,
          requires_scribe, source_version, eligible)
         VALUES (
           $1,$2,$3,$4,$5,now(),
           false,false,1,true
         )`,
        [
          candidateId,
          applicationId,
          EXAM_ID,
          `Scenario 4 Candidate ${i + 1}`,
          preferences,
        ],
      );

      await client.query(
        `INSERT INTO photo_versions
         (candidate_id,version,object_key,checksum)
         VALUES ($1,1,$2,$3)`,
        [
          candidateId,
          "demo/photo-placeholder.png",
          "scenario4-synthetic-photo",
        ],
      );

      await client.query(
        `INSERT INTO allocations
         (candidate_id,exam_id,seat_id,run_id,status)
         VALUES ($1,$2,$3,$4,'ACTIVE')`,
        [candidateId, EXAM_ID, seat.id, runId],
      );
    }

    await client.query("COMMIT");

    console.log("PASS: 20 synthetic candidates allocated");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function snapshot() {
  const result = await db.pool.query(
    `SELECT
       ac.id,
       ac.candidate_id,
       ac.status AS card_status,
       ac.object_key,
       ac.qr_token,
       j.id AS job_id,
       j.status AS job_status,
       j.attempts,
       j.claim_token
     FROM admit_cards ac
     JOIN admit_card_jobs j ON j.card_id=ac.id
     WHERE ac.exam_id=$1
     AND ac.candidate_id=ANY($2::uuid[])
     ORDER BY ac.id`,
    [EXAM_ID, candidateIds],
  );

  return result.rows;
}

async function main() {
  console.log("=== SCENARIO 4: BULK WORKER RECOVERY ===");

  await seed();

  await planAdmitCards(EXAM_ID);

  const initial = await snapshot();

  assert.equal(initial.length, TOTAL);

  assert.ok(
    initial.every(
      (row) => row.job_status === "PENDING",
    ),
  );

  console.log("PASS: 20 persistent generation jobs");

  await planAdmitCards(EXAM_ID);

  assert.equal((await snapshot()).length, TOTAL);

  console.log("PASS: Repeated planning creates no duplicates");

  const start = performance.now();

  const worker = startWorker(CRASH_AFTER);

  const exitCode = await new Promise<number | null>(
    (resolve, reject) => {
      const timer = setTimeout(60000).then(() => {
        if (worker.exitCode === null) {
          worker.kill();
        }
      });

      void timer;

      worker.once("error", reject);
      worker.once("exit", resolve);
    },
  );

  assert.equal(exitCode, 91);

  console.log("PASS: Worker process terminated");

  const interrupted = await snapshot();

  const completed = interrupted.filter(
    (row) => row.job_status === "COMPLETED",
  );

  const processing = interrupted.filter(
    (row) => row.job_status === "PROCESSING",
  );

  const pending = interrupted.filter(
    (row) => row.job_status === "PENDING",
  );

  assert.equal(completed.length, 10);
  assert.equal(processing.length, 1);
  assert.equal(pending.length, 9);

  console.log("PASS: Mid-batch state verified", {
    completed: completed.length,
    interrupted: processing.length,
    pending: pending.length,
  });

  const interruptedJobId = processing[0].job_id;

  console.log("Restarting worker...");

  const recovered = startWorker(-1);

  try {
    const deadline = Date.now() + 120000;

    let rows = await snapshot();

    while (
      rows.some(
        (row) => row.job_status !== "COMPLETED",
      )
    ) {
      assert.ok(
        Date.now() < deadline,
        "Recovery deadline exceeded",
      );

      assert.equal(
        recovered.exitCode,
        null,
        "Recovery worker terminated unexpectedly",
      );

      await setTimeout(1000);

      rows = await snapshot();
    }

    assert.equal(rows.length, TOTAL);

    const recoveredJob = rows.find(
      (row) => row.job_id === interruptedJobId,
    );

    assert.ok(recoveredJob);
    assert.ok(recoveredJob.attempts >= 2);

    console.log("PASS: Interrupted job reclaimed after lease expiry");

    assert.ok(
      rows.every(
        (row) => row.card_status === "READY",
      ),
    );

    console.log("PASS: All 20 admit cards ready");

    assert.equal(
      new Set(rows.map((r) => r.candidate_id)).size,
      TOTAL,
    );

    assert.equal(
      new Set(rows.map((r) => r.id)).size,
      TOTAL,
    );

    assert.equal(
      new Set(rows.map((r) => r.job_id)).size,
      TOTAL,
    );

    assert.equal(
      new Set(rows.map((r) => r.qr_token)).size,
      TOTAL,
    );

    assert.equal(
      new Set(rows.map((r) => r.object_key)).size,
      TOTAL,
    );

    console.log("PASS: No duplicate cards, jobs or QR tokens");

    for (const row of rows) {
      assert.ok(row.object_key);

      const pdf = await readFile(
        resolve(DIRECTORY, row.object_key),
      );

      assert.ok(pdf.length > 500);

      assert.equal(
        pdf.subarray(0, 5).toString(),
        "%PDF-",
      );
    }

    console.log("PASS: All 20 generated PDF files exist");

    const events = await db.pool.query(
      `SELECT
         envelope->'payload'->>'cardId' AS card_id,
         COUNT(*)::int AS count
       FROM outbox_events
       WHERE event_type='admit_card.ready'
       AND envelope->'payload'->>'cardId'
         = ANY($1::text[])
       GROUP BY 1`,
      [rows.map((row) => row.id)],
    );

    assert.equal(events.rows.length, TOTAL);

    assert.ok(
      events.rows.every((row) => row.count === 1),
    );

    console.log("PASS: Exactly one ready event per card");

    const seconds =
      (performance.now() - start) / 1000;

    console.log(JSON.stringify({
      expectedCards: TOTAL,
      readyCards: rows.length,
      completedJobs: TOTAL,
      lostJobs: 0,
      duplicateCards: 0,
      duplicateJobs: 0,
      verifiedPDFs: TOTAL,
      readyEvents: events.rows.length,
      interruptedJobAttempts: recoveredJob.attempts,
      totalRecoverySeconds: Number(seconds.toFixed(2)),
      fixtureRunId: runId,
    }, null, 2));

    console.log("\nSCENARIO 4: PASS");
  } finally {
    recovered.kill();
  }
}

main()
  .catch((error) => {
    console.error("SCENARIO 4: FAIL", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });
