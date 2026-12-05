import { config } from "dotenv";

import { createDatabase } from "../services/evaluation/src/db/client.js";

import {
  preparePublication,
  activatePublication,
} from "../services/publication/src/domain/publication-service.js";

config();

const examId = "11111111-1111-4111-8111-111111111111";

async function main() {
  const db = createDatabase();

  try {
    const result = await db.pool.query(
      `SELECT
         k.id AS key_id,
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
       JOIN answer_sheets sh
         ON sh.id=sc.sheet_id
       WHERE sr.exam_id=$1
         AND sr.status='COMPLETED'
         AND k.version=2
         AND nv.version=1`,
      [examId],
    );

    const first = result.rows[0];

    if (!first || result.rows.length !== 1) {
      throw new Error("Expected one synthetic demo result");
    }

    const publishAt = "2026-12-05T00:00:00.000Z";

    const revision = await preparePublication({
      examId,
      keyVersionId: first.key_id,
      scoringRunId: first.run_id,
      normalisationVersionId: first.normalisation_id,
      revisionNumber: 1,
      expectedCount: first.expected_count,
      reason: "Demo publication using revised answer key",
      publishAt,
      candidates: result.rows.map((row) => ({
        candidateId: row.candidate_id,
        shiftId: row.shift_id,
        sheetId: row.sheet_id,
        sheetImageHash: row.image_hash,
        scoreId: row.score_id,
        normalisedScoreId: row.normalised_score_id,
        rawMarks: Number(row.raw_marks),
        normalisedMarks: Number(row.normalised_marks),
        wrongCount: row.wrong_count,
        dateOfBirth: "1998-06-15",
        explanation: row.breakdown,
      })),
    });

    console.log("PASS: Result revision prepared");

    if (revision.status !== "PUBLISHED") {
      let rejected = false;

      try {
        await activatePublication(revision.id, new Date("2026-12-04T23:59:59.000Z"));
      } catch (error) {
        if (error instanceof Error && error.message === "Publication time not reached") {
          rejected = true;
        } else {
          throw error;
        }
      }

      if (!rejected) {
        throw new Error("Premature publication allowed");
      }

      console.log("PASS: Early publication prevented");
    }

    const published = await activatePublication(revision.id, new Date(publishAt));

    if (published.status !== "PUBLISHED") {
      throw new Error("Publication failed");
    }

    console.log("PASS: Results published");

    const repeated = await activatePublication(revision.id);

    if (repeated.id !== published.id) {
      throw new Error("Duplicate publication");
    }

    console.log("PASS: Publication is idempotent");
    console.log("Revision ID:", published.id);
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
