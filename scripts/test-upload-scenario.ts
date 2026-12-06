import assert from "node:assert/strict";
import { config } from "dotenv";
import { createHash, randomUUID } from "node:crypto";

import { issueToken } from "../packages/contracts/src/auth.js";

import {
  createDatabase as createExamDatabase,
} from "../services/exam-operations/src/db/client.js";

import {
  createDatabase as createEvaluationDatabase,
} from "../services/evaluation/src/db/client.js";

config();

const API = "http://127.0.0.1:3003/api";

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const hubA = issueToken({
  sub: "scenario7-hub-a",
  role: "SCANNING_HUB",
  hubId: "44444444-4444-4444-8444-444444444441",
});

const hubB = issueToken({
  sub: "scenario7-hub-b",
  role: "SCANNING_HUB",
  hubId: "44444444-4444-4444-8444-444444444442",
});

function hash(data: Buffer | string) {
  return createHash("sha256").update(data).digest("hex");
}

async function request(
  path: string,
  method = "GET",
  body?: unknown,
  token = hubA,
  expected?: number,
) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined
      ? {}
      : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });

  const data = await response.json();

  if (expected !== undefined) {
    assert.equal(
      response.status,
      expected,
      JSON.stringify(data),
    );
  } else {
    assert.ok(response.ok, JSON.stringify(data));
  }

  return data;
}

const exam = createExamDatabase();
const evaluation = createEvaluationDatabase();

async function main() {
  console.log(
    "=== SCENARIO 7: RESUMABLE UPLOAD RECOVERY ===",
  );

  const allocations = await exam.pool.query(
    `SELECT a.candidate_id, s.shift_id
     FROM allocations a
     JOIN seats s ON s.id=a.seat_id
     WHERE a.exam_id=$1
     AND a.status='ACTIVE'
     ORDER BY a.assigned_at,a.candidate_id`,
    [EXAM_ID],
  );

  const existingSheets = await evaluation.pool.query(
    `SELECT candidate_id
     FROM answer_sheets
     WHERE exam_id=$1`,
    [EXAM_ID],
  );

  const used = new Set(
    existingSheets.rows.map((r) => r.candidate_id),
  );

  const allocation = allocations.rows.find(
    (r) => !used.has(r.candidate_id),
  );

  assert.ok(
    allocation,
    "No fresh allocated candidate available",
  );

  const sheet = {
    candidateId: allocation.candidate_id,
    shiftId: allocation.shift_id,
    imageHash: hash(
      `scenario7-sheet-${allocation.candidate_id}`,
    ),
    objectKey:
      `demo/scenario7-${allocation.candidate_id}.png`,
    answers: Array.from(
      { length: 150 },
      (_, i) => i % 5 === 0 ? null : "A",
    ),
  };

  const bytes = Buffer.from(JSON.stringify([sheet]));

  const part = {
    checksum: hash(bytes),
    content: bytes.toString("base64"),
  };

  const batch = {
    examId: EXAM_ID,
    batchKey: randomUUID(),
    expectedParts: 2,
    expectedSheets: 2,
    manifestHash: hash(
      [part.checksum,part.checksum].join(":"),
    ),
  };

  const session = await request(
    "/uploads","POST",batch,hubA,201,
  );

  const repeatedSession = await request(
    "/uploads","POST",batch,hubA,200,
  );

  assert.equal(repeatedSession.id,session.id);

  console.log("PASS: Batch creation is idempotent");

  await request(
    `/uploads/${session.id}/parts/1`,
    "PUT",part,hubA,201,
  );

  console.log("PASS: First upload part persisted");

  const resumed = await request(
    `/uploads/${session.id}`,
  );

  assert.deepEqual(resumed.received,[1]);
  assert.deepEqual(resumed.missing,[2]);

  console.log("PASS: Interrupted upload state preserved");

  await request(
    `/uploads/${session.id}/complete`,
    "POST",undefined,hubA,409,
  );

  console.log("PASS: Premature completion rejected");

  await request(
    `/uploads/${session.id}`,
    "GET",undefined,hubB,404,
  );

  await request(
    `/uploads/${session.id}/parts/2`,
    "PUT",part,hubB,404,
  );

  await request(
    `/uploads/${session.id}/complete`,
    "POST",undefined,hubB,404,
  );

  console.log("PASS: Cross-hub session access rejected");

  const duplicate = await request(
    `/uploads/${session.id}/parts/1`,
    "PUT",part,hubA,200,
  );

  assert.equal(duplicate.duplicate,true);

  console.log("PASS: Duplicate part retry ignored");

  const changedBytes = Buffer.from(
    JSON.stringify([{
      ...sheet,
      answers: Array(150).fill("B"),
    }]),
  );

  await request(
    `/uploads/${session.id}/parts/1`,
    "PUT",
    {
      checksum: hash(changedBytes),
      content: changedBytes.toString("base64"),
    },
    hubA,
    409,
  );

  console.log("PASS: Conflicting part rejected");

  await request(
    `/uploads/${session.id}/parts/2`,
    "PUT",
    {
      ...part,
      checksum: "0".repeat(64),
    },
    hubA,
    400,
  );

  console.log("PASS: Invalid checksum rejected");

  await request(
    `/uploads/${session.id}/parts/2`,
    "PUT",part,hubA,201,
  );

  const ready = await request(
    `/uploads/${session.id}`,
  );

  assert.deepEqual(ready.missing,[]);

  console.log("PASS: Missing part successfully resumed");

  const completed = await request(
    `/uploads/${session.id}/complete`,
    "POST",
  );

  assert.equal(completed.status,"COMPLETED");
  assert.equal(completed.inserted,1);
  assert.equal(completed.duplicates,1);
  assert.equal(completed.conflicts,0);

  console.log("PASS: Batch completed with one unique sheet");

  const secondHub = await request(
    "/uploads","POST",batch,hubB,201,
  );

  assert.notEqual(secondHub.id,session.id);

  await request(
    `/uploads/${secondHub.id}/parts/1`,
    "PUT",part,hubB,201,
  );

  await request(
    `/uploads/${secondHub.id}/parts/2`,
    "PUT",part,hubB,201,
  );

  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      request(
        `/uploads/${secondHub.id}/complete`,
        "POST",undefined,hubB,
      ),
    ),
  );

  const successful = results.filter(
    (r) => r.duplicate !== true,
  );

  assert.equal(successful.length,1);
  assert.equal(successful[0].inserted,0);
  assert.equal(successful[0].duplicates,2);
  assert.equal(successful[0].conflicts,0);

  assert.equal(
    results.filter(
      (r) => r.duplicate === true,
    ).length,
    4,
  );

  console.log("PASS: Cross-hub duplicate batch detected");
  console.log("PASS: Concurrent completion is idempotent");

  const stored = await evaluation.pool.query(
    `SELECT *
     FROM answer_sheets
     WHERE exam_id=$1
     AND candidate_id=$2`,
    [EXAM_ID,sheet.candidateId],
  );

  assert.equal(stored.rows.length,1);
  assert.equal(stored.rows[0].image_hash,sheet.imageHash);
  assert.equal(stored.rows[0].shift_id,sheet.shiftId);

  assert.deepEqual(
    stored.rows[0].extracted_answers,
    sheet.answers,
  );

  console.log("PASS: Original answer sheet preserved");

  const parts = await evaluation.pool.query(
    `SELECT COUNT(*)::int AS count
     FROM upload_parts
     WHERE session_id=ANY($1::uuid[])`,
    [[session.id,secondHub.id]],
  );

  assert.equal(parts.rows[0].count,4);

  console.log("PASS: Exactly four unique upload parts");

  const events = await evaluation.pool.query(
    `SELECT
       envelope->'payload'->>'sessionId' AS session_id,
       COUNT(*)::int AS count
     FROM outbox_events
     WHERE event_type='scan.upload.completed'
     AND envelope->'payload'->>'sessionId'
       =ANY($1::text[])
     GROUP BY 1`,
    [[session.id,secondHub.id]],
  );

  assert.equal(events.rows.length,2);
  assert.ok(
    events.rows.every((row) => row.count === 1),
  );

  console.log("PASS: Exactly one completion event per batch");

  console.log(JSON.stringify({
    scanningHubs: 2,
    completedBatches: 2,
    receivedSheetSubmissions: 4,
    uniqueAnswerSheets: 1,
    duplicateSubmissions: 3,
    duplicateCompletionRequests: 4,
    uniqueUploadParts: 4,
    completionEvents: 2,
    lostSheets: 0,
    duplicateStoredSheets: 0,
    candidateId: sheet.candidateId,
    answerSheetId: stored.rows[0].id,
  },null,2));

  console.log("\nSCENARIO 7: PASS");
}

main()
  .catch((error) => {
    console.error("SCENARIO 7: FAIL",error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.all([
      exam.close(),
      evaluation.close(),
    ]);
  });
