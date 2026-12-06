import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { issueToken } from "../packages/contracts/src/auth.js";

import {
  createDatabase as createEvaluationDatabase,
} from "../services/evaluation/src/db/client.js";

import {
  createDatabase as createPublicationDatabase,
} from "../services/publication/src/db/client.js";

import {
  preparePublication,
  activatePublication,
  type PublicationInput,
} from "../services/publication/src/domain/publication-service.js";

config();

const EXAM_ID =
  "11111111-1111-4111-8111-111111111111";

const evaluation = createEvaluationDatabase();
const publication = createPublicationDatabase();

async function main() {
  console.log("=== SCENARIO 10: PUBLICATION ===");

  const result = await evaluation.pool.query(
    `SELECT
       k.id AS key_id,
       k.version AS key_version,
       k.status AS key_status,
       k.reason,
       sr.id AS run_id,
       sr.expected_count,
       nv.id AS normalisation_id,
       ns.id AS normalised_score_id,
       ns.marks AS normalised_marks,
       sc.id AS score_id,
       sc.raw_marks,
       sc.wrong_count,
       sc.breakdown,
       sh.id AS sheet_id,
       sh.candidate_id,
       sh.shift_id,
       sh.image_hash
     FROM scoring_runs sr
     JOIN answer_key_versions k
       ON k.id=sr.key_version_id
     JOIN normalisation_versions nv
       ON nv.scoring_run_id=sr.id
     JOIN scores sc
       ON sc.key_version_id=k.id
     JOIN normalised_scores ns
       ON ns.score_id=sc.id
       AND ns.normalisation_version_id=nv.id
     JOIN answer_sheets sh ON sh.id=sc.sheet_id
     WHERE sr.exam_id=$1
     AND sr.status='COMPLETED'
     AND k.version=(
       SELECT MAX(version)
       FROM answer_key_versions
       WHERE exam_id=$1
     )
     AND nv.version=1
     ORDER BY sh.candidate_id`,
    [EXAM_ID],
  );

  const first = result.rows[0];

  assert.ok(first);

  assert.equal(
    result.rows.length,
    first.expected_count,
  );

  assert.ok(
    first.reason.includes("Objection review"),
  );

  const revision = await publication.pool.query(
    `SELECT COALESCE(MAX(revision_number),0)+1 AS next
     FROM result_revisions
     WHERE exam_id=$1`,
    [EXAM_ID],
  );

  const publishAt = new Date().toISOString();

  const input: PublicationInput = {
    examId:EXAM_ID,
    keyVersionId:first.key_id,
    scoringRunId:first.run_id,
    normalisationVersionId:first.normalisation_id,
    revisionNumber:revision.rows[0].next,
    expectedCount:first.expected_count,
    reason:first.reason,
    publishAt,
    candidates:result.rows.map((row)=>({
      candidateId:row.candidate_id,
      shiftId:row.shift_id,
      sheetId:row.sheet_id,
      sheetImageHash:row.image_hash,
      scoreId:row.score_id,
      normalisedScoreId:row.normalised_score_id,
      rawMarks:Number(row.raw_marks),
      normalisedMarks:Number(row.normalised_marks),
      wrongCount:row.wrong_count,
      dateOfBirth:"1998-06-15",
      explanation:row.breakdown,
    })),
  };

  if (first.key_status === "PROVISIONAL") {
    await assert.rejects(
      ()=>preparePublication(input),
      /Publication requires complete final-key scores/,
    );

    console.log(
      "PASS: Provisional-key publication rejected",
    );

    const existingFinal = await evaluation.pool.query(
      `SELECT id FROM answer_key_versions
       WHERE exam_id=$1 AND status='FINAL'`,
      [EXAM_ID],
    );

    assert.equal(
      existingFinal.rows.length,
      0,
      "Another final key exists; do not overwrite it",
    );

    // Explicit finalisation of synthetic test key.
    await evaluation.pool.query(
      `UPDATE answer_key_versions
       SET status='FINAL'
       WHERE id=$1 AND status='PROVISIONAL'`,
      [first.key_id],
    );

    console.log("PASS: Revised synthetic key finalised");
  } else {
    assert.equal(first.key_status,"FINAL");
    console.log("INFO: Key already finalised");
  }

  await assert.rejects(
    ()=>preparePublication({
      ...input,
      candidates:input.candidates.slice(1),
    }),
    /Incomplete scoring results/,
  );

  console.log("PASS: Incomplete publication rejected");

  const prepared = await preparePublication(input);

  assert.equal(prepared.status,"SCHEDULED");

  const repeated = await preparePublication(input);

  assert.equal(repeated.id,prepared.id);

  console.log(
    "PASS: Complete result revision prepared idempotently",
  );

  await assert.rejects(
    ()=>activatePublication(
      prepared.id,
      new Date(Date.parse(publishAt)-1000),
    ),
    /Publication time not reached/,
  );

  console.log("PASS: Early publication rejected");

  const published = await activatePublication(
    prepared.id,
    new Date(publishAt),
  );

  assert.equal(published.status,"PUBLISHED");

  const publishedAgain =
    await activatePublication(prepared.id);

  assert.equal(publishedAgain.id,published.id);

  console.log("PASS: Publication completed idempotently");

  const base =
    "http://127.0.0.1:3004/api/results";

  for (const candidate of input.candidates) {
    const token = issueToken({
      sub:candidate.candidateId,
      role:"CANDIDATE",
    });

    const response = await fetch(
      `${base}/${EXAM_ID}`,
      {
        headers:{
          Authorization:`Bearer ${token}`,
        },
        signal:AbortSignal.timeout(5000),
      },
    );

    assert.equal(response.status,200);

    const visible = await response.json();

    assert.equal(
      visible.reason,
      input.reason,
    );

    assert.equal(
      visible.revision_number,
      input.revisionNumber,
    );

    assert.equal(
      Number(visible.raw_marks),
      candidate.rawMarks,
    );

    assert.equal(
      Number(visible.normalised_marks),
      candidate.normalisedMarks,
    );

    assert.equal(
      visible.score_explanation.length,
      150,
    );
  }

  console.log(
    "PASS: Every candidate can view corrected marks and reasons",
  );

  const strangerToken = issueToken({
    sub:randomUUID(),
    role:"CANDIDATE",
  });

  const stranger = await fetch(
    `${base}/${EXAM_ID}`,
    {
      headers:{
        Authorization:`Bearer ${strangerToken}`,
      },
    },
  );

  assert.equal(stranger.status,404);

  console.log(
    "PASS: Unrelated candidate cannot access results",
  );

  const traceability = await publication.pool.query(
    `SELECT COUNT(*)::int AS count
     FROM candidate_results
     WHERE revision_id=$1
     AND sheet_id IS NOT NULL
     AND sheet_image_hash IS NOT NULL
     AND score_id IS NOT NULL
     AND normalised_score_id IS NOT NULL`,
    [published.id],
  );

  assert.equal(
    traceability.rows[0].count,
    input.expectedCount,
  );

  console.log(
    "PASS: Result traceability references preserved",
  );

  const events = await publication.pool.query(
    `SELECT COUNT(*)::int AS count
     FROM outbox_events
     WHERE event_type='result.published'
     AND envelope->'payload'->>'revisionId'=$1`,
    [published.id],
  );

  assert.equal(events.rows[0].count,1);

  console.log(
    "PASS: Exactly one publication event",
  );

  console.log(JSON.stringify({
    publishedCandidates:input.expectedCount,
    finalKeyVersion:first.key_version,
    revisionNumber:input.revisionNumber,
    revisionId:published.id,
    candidateVisibleReasons:true,
    earlyPublicationBlocked:true,
    duplicatePublicationEvents:0,
    unauthorisedResultAccessBlocked:true,
  },null,2));

  console.log("\nSCENARIO 10 PUBLICATION: PASS");
}

main()
  .catch((error)=>{
    console.error("PUBLICATION: FAIL",error);
    process.exitCode=1;
  })
  .finally(async()=>{
    await Promise.all([
      evaluation.close(),
      publication.close(),
    ]);
  });
