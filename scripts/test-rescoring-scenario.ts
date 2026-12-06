import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { config } from "dotenv";

import {
  createDatabase as createExamDatabase,
} from "../services/exam-operations/src/db/client.js";

import {
  createDatabase as createEvaluationDatabase,
} from "../services/evaluation/src/db/client.js";

import {
  runScoring,
} from "../services/evaluation/src/domain/scoring-service.js";

config();

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const exam = createExamDatabase();
const evaluation = createEvaluationDatabase();

const testId = randomUUID();

const reason =
  "Objection review: answers 2, 3 and 4 revised; question 1 dropped";

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function seedSheets() {
  const allocations = await exam.pool.query(
    `SELECT a.candidate_id,s.shift_id
     FROM allocations a
     JOIN seats s ON s.id=a.seat_id
     WHERE a.exam_id=$1
     AND a.status='ACTIVE'
     ORDER BY s.shift_id,a.candidate_id`,
    [EXAM_ID],
  );

  const groups = new Map<string, typeof allocations.rows>();

  for (const row of allocations.rows) {
    const group = groups.get(row.shift_id) ?? [];
    group.push(row);
    groups.set(row.shift_id,group);
  }

  assert.ok(
    groups.size >= 2,
    "At least two allocated shifts required",
  );

  const selected = [...groups.values()]
    .flatMap((group) => group.slice(0,3));

  assert.ok(selected.length >= 6);

  const client = await evaluation.pool.connect();

  try {
    await client.query("BEGIN");

    const session = await client.query(
      `INSERT INTO upload_sessions
       (exam_id,hub_id,batch_key,
        expected_parts,expected_sheets,
        manifest_hash,status,completed_at)
       VALUES (
         $1,$2,$3,1,$4,$5,'COMPLETED',now()
       )
       RETURNING id`,
      [
        EXAM_ID,
        "44444444-4444-4444-8444-444444444441",
        `scenario10-${testId}`,
        selected.length,
        hash(testId),
      ],
    );

    for (let i=0;i<selected.length;i++) {
      const row = selected[i];

      const answers = Array.from(
        { length: 150 },
        (_, question) => {
          if (question % (5+i%3) === 0) {
            return null;
          }

          if (i%3 === 1 && question%4 === 0) {
            return "B";
          }

          if (i%3 === 2 && question%3 === 0) {
            return "C";
          }

          return "A";
        },
      );

      await client.query(
        `INSERT INTO answer_sheets
         (exam_id,candidate_id,shift_id,session_id,
          image_hash,object_key,extracted_answers,
          status,verified_at)
         VALUES (
           $1,$2,$3,$4,$5,$6,$7::jsonb,
           'VERIFIED',now()
         )
         ON CONFLICT (exam_id,candidate_id)
         DO NOTHING`,
        [
          EXAM_ID,
          row.candidate_id,
          row.shift_id,
          session.rows[0].id,
          hash(`scenario10-${row.candidate_id}`),
          `demo/scenario10-${row.candidate_id}.png`,
          JSON.stringify(answers),
        ],
      );

      await client.query(
        `UPDATE answer_sheets
         SET status='VERIFIED',verified_at=now()
         WHERE exam_id=$1 AND candidate_id=$2
         AND status='UPLOADED'`,
        [EXAM_ID,row.candidate_id],
      );

      await client.query(
        `INSERT INTO attendance
         (exam_id,candidate_id,shift_id,status,
          source_version,recorded_at)
         VALUES ($1,$2,$3,'PRESENT',1,now())
         ON CONFLICT DO NOTHING`,
        [EXAM_ID,row.candidate_id,row.shift_id],
      );
    }

    await client.query("COMMIT");

    console.log(
      "PASS: Multi-shift scoring fixtures prepared",
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function createKey(revised: boolean) {
  const shifts = await exam.pool.query(
    `SELECT DISTINCT s.shift_id
     FROM allocations a
     JOIN seats s ON s.id=a.seat_id
     WHERE a.exam_id=$1
     AND a.status='ACTIVE'
     ORDER BY s.shift_id`,
    [EXAM_ID],
  );

  const client = await evaluation.pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      [EXAM_ID],
    );

    const version = await client.query(
      `SELECT COALESCE(MAX(version),0)+1 AS next_version
       FROM answer_key_versions
       WHERE exam_id=$1`,
      [EXAM_ID],
    );

    const key = await client.query(
      `INSERT INTO answer_key_versions
       (exam_id,version,status,reason,published_at)
       VALUES ($1,$2,'PROVISIONAL',$3,now())
       RETURNING id,version`,
      [
        EXAM_ID,
        version.rows[0].next_version,
        revised
          ? reason
          : "Scenario 10 initial key",
      ],
    );

    const keyId = key.rows[0].id;

    for (const shift of shifts.rows) {
      await client.query(
        `INSERT INTO answer_key_questions
         (key_version_id,shift_id,question_number,
          accepted_answers,dropped)
         SELECT
           $1,$2,n,
           CASE
             WHEN $3::boolean AND n IN (2,3,4)
               THEN ARRAY['B']::text[]
             ELSE ARRAY['A']::text[]
           END,
           ($3::boolean AND n=1)
         FROM generate_series(1,150) n`,
        [keyId,shift.shift_id,revised],
      );
    }

    await client.query("COMMIT");

    return key.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function scores(keyId: string) {
  const result = await evaluation.pool.query(
    `SELECT
       s.id,
       s.sheet_id,
       sh.candidate_id,
       sh.shift_id,
       sh.image_hash,
       sh.extracted_answers,
       s.raw_marks,
       s.correct_count,
       s.wrong_count,
       s.blank_count,
       s.dropped_count,
       s.breakdown,
       ns.marks AS normalised_marks,
       ns.normalisation_version_id
     FROM scores s
     JOIN answer_sheets sh ON sh.id=s.sheet_id
     JOIN normalised_scores ns ON ns.score_id=s.id
     WHERE s.key_version_id=$1
     ORDER BY s.sheet_id`,
    [keyId],
  );

  return result.rows;
}

function expectedMarks(
  answers: (string | null)[],
  revised: boolean,
) {
  let quarters = 0;

  for (let i=0;i<answers.length;i++) {
    const n = i+1;

    if (revised && n===1) {
      quarters+=4;
      continue;
    }

    const correct =
      revised && [2,3,4].includes(n)
        ? "B" : "A";

    const answer = answers[i];

    if (answer===null) continue;

    quarters += answer===correct ? 4 : -1;
  }

  return quarters/4;
}

function populationStats(values: number[]) {
  const mean =
    values.reduce((sum,n)=>sum+n,0)/values.length;

  const sd = Math.sqrt(
    values.reduce(
      (sum,n)=>sum+(n-mean)**2,0,
    )/values.length,
  );

  return {mean,sd};
}

function verifyNormalisation(
  rows: Awaited<ReturnType<typeof scores>>,
) {
  const overall = populationStats(
    rows.map((r)=>Number(r.raw_marks)),
  );

  const groups = new Map<string,number[]>();

  for (const row of rows) {
    const group = groups.get(row.shift_id) ?? [];
    group.push(Number(row.raw_marks));
    groups.set(row.shift_id,group);
  }

  assert.ok(groups.size>=2);

  for (const row of rows) {
    const shift = populationStats(
      groups.get(row.shift_id)!,
    );

    const raw = Number(row.raw_marks);

    const expected = shift.sd===0
      ? overall.mean
      : (
          (raw-shift.mean)/shift.sd
        )*overall.sd+overall.mean;

    assert.ok(
      Math.abs(
        Number(row.normalised_marks) -
        Number(expected.toFixed(2)),
      )<0.000001,
    );
  }

  return {overall,shifts:groups.size};
}

async function main() {
  console.log(
    "=== SCENARIO 10: REVISED KEY RESCORING ===",
  );

  await seedSheets();

  const initial = await createKey(false);

  console.log(
    "PASS: Initial key created",
    initial.version,
  );

  const firstRun = await runScoring(
    EXAM_ID,initial.id,
  );

  assert.equal(firstRun.status,"COMPLETED");

  const original = await scores(initial.id);

  assert.ok(original.length>=6);

  assert.equal(
    firstRun.expected_count,
    original.length,
  );

  assert.equal(
    firstRun.completed_count,
    original.length,
  );

  for (const row of original) {
    assert.equal(
      Number(row.raw_marks),
      expectedMarks(row.extracted_answers,false),
    );

    assert.equal(row.breakdown.length,150);
  }

  const originalSnapshot = JSON.stringify(original);

  const initialStats =
    verifyNormalisation(original);

  console.log(
    "PASS: Initial raw scores and normalisation verified",
  );

  const revised = await createKey(true);

  assert.equal(
    revised.version,
    initial.version+1,
  );

  console.log(
    "PASS: Revised answer key created",
    revised.version,
  );

  const differences = await evaluation.pool.query(
    `SELECT a.shift_id,
       COUNT(*) FILTER (
         WHERE a.accepted_answers
           IS DISTINCT FROM b.accepted_answers
       )::int AS changed,
       COUNT(*) FILTER (
         WHERE a.dropped IS DISTINCT FROM b.dropped
       )::int AS dropped
     FROM answer_key_questions a
     JOIN answer_key_questions b
       ON a.shift_id=b.shift_id
       AND a.question_number=b.question_number
     WHERE a.key_version_id=$1
       AND b.key_version_id=$2
     GROUP BY a.shift_id`,
    [initial.id,revised.id],
  );

  assert.ok(differences.rows.length>=2);

  for (const row of differences.rows) {
    assert.equal(row.changed,3);
    assert.equal(row.dropped,1);
  }

  console.log(
    "PASS: Exactly three answers revised and one dropped per shift",
  );

  const secondRun = await runScoring(
    EXAM_ID,revised.id,
  );

  assert.equal(secondRun.status,"COMPLETED");

  const corrected = await scores(revised.id);

  assert.equal(corrected.length,original.length);

  assert.equal(
    secondRun.completed_count,
    original.length,
  );

  let changedRaw = 0;
  let changedNormalised = 0;

  const originalBySheet = new Map(
    original.map((row)=>[row.sheet_id,row]),
  );

  for (const row of corrected) {
    const previous =
      originalBySheet.get(row.sheet_id);

    assert.ok(previous);

    assert.notEqual(row.id,previous.id);

    assert.equal(
      Number(row.raw_marks),
      expectedMarks(row.extracted_answers,true),
    );

    assert.equal(row.dropped_count,1);
    assert.equal(row.breakdown.length,150);

    const dropped = row.breakdown.find(
      (q: {questionNumber:number}) =>
        q.questionNumber===1,
    );

    assert.equal(dropped.outcome,"DROPPED");
    assert.equal(dropped.marks,1);

    if (
      Number(row.raw_marks)!==
      Number(previous.raw_marks)
    ) {
      changedRaw++;
    }

    if (
      Number(row.normalised_marks)!==
      Number(previous.normalised_marks)
    ) {
      changedNormalised++;
    }
  }

  assert.ok(changedRaw>0);

  console.log(
    "PASS: All verified candidates rescored",
  );

  console.log(
    "PASS: Revised raw marks independently verified",
  );

  console.log(
    "PASS: Question-level correction explanations verified",
  );

  const revisedStats =
    verifyNormalisation(corrected);

  assert.notEqual(
    corrected[0].normalisation_version_id,
    original[0].normalisation_version_id,
  );

  console.log(
    "PASS: Multi-shift normalisation recomputed and verified",
  );

  const unchanged = await scores(initial.id);

  assert.equal(
    JSON.stringify(unchanged),
    originalSnapshot,
  );

  console.log(
    "PASS: Original score records remain unchanged",
  );

  const repeated = await runScoring(
    EXAM_ID,revised.id,
  );

  assert.equal(repeated.id,secondRun.id);

  assert.equal(
    JSON.stringify(await scores(revised.id)),
    JSON.stringify(corrected),
  );

  console.log(
    "PASS: Repeated scoring cannot duplicate scores",
  );

  const events = await evaluation.pool.query(
    `SELECT
       envelope->'payload'->>'scoringRunId' AS run_id,
       COUNT(*)::int AS count
     FROM outbox_events
     WHERE event_type='normalisation.completed'
       AND envelope->'payload'->>'scoringRunId'
         =ANY($1::text[])
     GROUP BY 1`,
    [[firstRun.id,secondRun.id]],
  );

  assert.equal(events.rows.length,2);

  assert.ok(
    events.rows.every((r)=>r.count===1),
  );

  console.log(
    "PASS: Exactly one normalisation completion event per run",
  );

  const keyReason = await evaluation.pool.query(
    `SELECT reason FROM answer_key_versions
     WHERE id=$1`,
    [revised.id],
  );

  assert.equal(keyReason.rows[0].reason,reason);

  console.log(
    "PASS: Revision reason preserved",
  );

  console.table(
    corrected.map((row)=>{
      const previous =
        originalBySheet.get(row.sheet_id)!;

      return {
        candidate:row.candidate_id.slice(0,8),
        originalRaw:Number(previous.raw_marks),
        revisedRaw:Number(row.raw_marks),
        originalNormalised:
          Number(previous.normalised_marks),
        revisedNormalised:
          Number(row.normalised_marks),
      };
    }),
  );

  console.log(JSON.stringify({
    candidatesScored:original.length,
    candidatesRescored:corrected.length,
    shifts:revisedStats.shifts,
    initialKeyVersion:initial.version,
    revisedKeyVersion:revised.version,
    initialKeyId:initial.id,
    revisedKeyId:revised.id,
    changedAnswersPerShift:3,
    droppedQuestionsPerShift:1,
    candidatesWithChangedRawMarks:changedRaw,
    candidatesWithChangedNormalisedMarks:
      changedNormalised,
    initialPopulationMean:initialStats.overall.mean,
    revisedPopulationMean:revisedStats.overall.mean,
    duplicateScores:0,
    originalScoresPreserved:true,
    correctionReason:reason,
    initialScoringRunId:firstRun.id,
    revisedScoringRunId:secondRun.id,
  },null,2));

  console.log("\nSCENARIO 10 SCORING: PASS");
}

main()
  .catch((error)=>{
    console.error("SCENARIO 10: FAIL",error);
    process.exitCode=1;
  })
  .finally(async()=>{
    await Promise.all([
      exam.close(),
      evaluation.close(),
    ]);
  });
