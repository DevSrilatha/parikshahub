import { config } from "dotenv";
import { createDatabase } from "../services/evaluation/src/db/client.js";
import { runScoring } from "../services/evaluation/src/domain/scoring-service.js";

config();

const examId = "11111111-1111-4111-8111-111111111111";
const candidateId = "56eb938e-560c-400a-bb99-4a4e7480ff22";

async function main() {
  const db = createDatabase();

  try {
    const sheet = await db.pool.query(
      `SELECT * FROM answer_sheets
       WHERE exam_id=$1 AND candidate_id=$2`,
      [examId, candidateId],
    );

    const record = sheet.rows[0];

    if (!record) {
      throw new Error("Demo answer sheet not found");
    }

    // Synthetic test fixture, not production verification.
    await db.pool.query(
      `INSERT INTO attendance
       (exam_id,candidate_id,shift_id,status,
        source_version,recorded_at)
       VALUES ($1,$2,$3,'PRESENT',1,now())
       ON CONFLICT DO NOTHING`,
      [examId, candidateId, record.shift_id],
    );

    await db.pool.query(
      `UPDATE answer_sheets
       SET status='VERIFIED',verified_at=now()
       WHERE id=$1 AND status='UPLOADED'`,
      [record.id],
    );

    for (const version of [1, 2]) {
      const client = await db.pool.connect();
      let keyId: string;

      try {
        await client.query("BEGIN");

        const existing = await client.query(
          `SELECT id FROM answer_key_versions
           WHERE exam_id=$1 AND version=$2`,
          [examId, version],
        );

        if (existing.rows[0]) {
          keyId = existing.rows[0].id;
        } else {
          const created = await client.query(
            `INSERT INTO answer_key_versions
             (exam_id,version,status,reason,published_at)
             VALUES ($1,$2,'PROVISIONAL',$3,now())
             RETURNING id`,
            [
              examId,
              version,
              version === 1
                ? "Initial answer key"
                : "Three revised answers and one dropped question",
            ],
          );

          keyId = created.rows[0].id;

          await client.query(
            `INSERT INTO answer_key_questions
             (key_version_id,shift_id,question_number,
              accepted_answers,dropped)
             SELECT $1,$2,n,
               CASE
                 WHEN $3=2 AND n IN (2,3,4)
                   THEN ARRAY['B']::text[]
                 ELSE ARRAY['A']::text[]
               END,
               ($3=2 AND n=1)
             FROM generate_series(1,150) n`,
            [keyId, record.shift_id, version],
          );
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }

      const result = await runScoring(examId, keyId);

      if (result.status !== "COMPLETED") {
        throw new Error("Scoring incomplete");
      }

      const repeat = await runScoring(examId, keyId);

      if (repeat.id !== result.id) {
        throw new Error("Duplicate scoring run");
      }

      console.log(`PASS: Key version ${version} scored`);
    }

    const results = await db.pool.query(
      `SELECT k.version,
              s.correct_count,
              s.wrong_count,
              s.blank_count,
              s.dropped_count,
              s.raw_marks,
              n.marks AS normalised_marks
       FROM scores s
       JOIN answer_key_versions k
         ON k.id=s.key_version_id
       JOIN normalised_scores n ON n.score_id=s.id
       WHERE s.sheet_id=$1
       ORDER BY k.version`,
      [record.id],
    );

    console.table(results.rows);

    if (
      results.rows.length !== 2 ||
      Number(results.rows[0]?.raw_marks) !== 120 ||
      Number(results.rows[1]?.raw_marks) !== 117.25
    ) {
      throw new Error("Unexpected scoring results");
    }

    console.log("PASS: Original score preserved");
    console.log("PASS: Revised score calculated");
    console.log("PASS: Normalisation completed");
    console.log("PASS: Duplicate scoring prevented");
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
