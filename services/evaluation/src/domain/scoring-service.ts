import { randomUUID } from "node:crypto";
import { createDatabase } from "../db/client.js";

import { calculateScore, normaliseScores, type KeyQuestion } from "./scoring.js";

export async function runScoring(examId: string, keyVersionId: string) {
  const database = createDatabase();
  const client = await database.pool.connect();

  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");

    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [examId]);

    const existing = await client.query(
      `SELECT * FROM scoring_runs
       WHERE exam_id=$1 AND key_version_id=$2`,
      [examId, keyVersionId],
    );

    if (existing.rows[0]?.status === "COMPLETED") {
      await client.query("COMMIT");
      return existing.rows[0];
    }

    if (existing.rowCount) {
      throw new Error("Existing unfinished scoring run");
    }

    const key = await client.query(
      `SELECT * FROM answer_key_versions
       WHERE id=$1 AND exam_id=$2
       AND status IN ('PROVISIONAL','FINAL')`,
      [keyVersionId, examId],
    );

    if (!key.rowCount) {
      throw new Error("Invalid answer key");
    }

    const unresolved = await client.query(
      `SELECT sc.id FROM sheet_conflicts sc
       JOIN answer_sheets s ON s.id=sc.sheet_id
       WHERE s.exam_id=$1 AND sc.resolved=false
       LIMIT 1`,
      [examId],
    );

    if (unresolved.rowCount) {
      throw new Error("Unresolved sheet conflicts");
    }

    const attendance = await client.query(
      `SELECT a.candidate_id
       FROM attendance a
       LEFT JOIN answer_sheets s
         ON s.exam_id=a.exam_id
         AND s.candidate_id=a.candidate_id
         AND s.shift_id=a.shift_id
         AND s.status IN ('VERIFIED','SCORED')
       WHERE a.exam_id=$1
         AND a.status='PRESENT'
         AND s.id IS NULL`,
      [examId],
    );

    if (attendance.rowCount) {
      throw new Error("Missing verified answer sheets");
    }

    const sheets = await client.query(
      `SELECT s.* FROM answer_sheets s
       JOIN attendance a
         ON a.exam_id=s.exam_id
         AND a.candidate_id=s.candidate_id
         AND a.shift_id=s.shift_id
       WHERE s.exam_id=$1
         AND s.status IN ('VERIFIED','SCORED')
         AND a.status='PRESENT'
       ORDER BY s.id`,
      [examId],
    );

    if (!sheets.rowCount) {
      throw new Error("No verified answer sheets");
    }

    const keys = await client.query(
      `SELECT * FROM answer_key_questions
       WHERE key_version_id=$1`,
      [keyVersionId],
    );

    const keyByShift = new Map<string, KeyQuestion[]>();

    for (const question of keys.rows) {
      const items = keyByShift.get(question.shift_id) ?? [];

      items.push({
        questionNumber: question.question_number,
        acceptedAnswers: question.accepted_answers,
        dropped: question.dropped,
      });

      keyByShift.set(question.shift_id, items);
    }

    const runId = randomUUID();

    await client.query(
      `INSERT INTO scoring_runs
       (id,exam_id,key_version_id,
        expected_count,completed_count,status)
       VALUES ($1,$2,$3,$4,0,'RUNNING')`,
      [runId, examId, keyVersionId, sheets.rowCount],
    );

    const rawScores = [];

    for (const sheet of sheets.rows) {
      const questions = keyByShift.get(sheet.shift_id);

      if (!questions) {
        throw new Error("Missing shift answer key");
      }

      const score = calculateScore(sheet.extracted_answers, questions);

      const scoreId = randomUUID();

      await client.query(
        `INSERT INTO scores
         (id,exam_id,sheet_id,key_version_id,
          correct_count,wrong_count,blank_count,
          dropped_count,raw_marks,breakdown)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
        [
          scoreId,
          examId,
          sheet.id,
          keyVersionId,
          score.correctCount,
          score.wrongCount,
          score.blankCount,
          score.droppedCount,
          score.rawMarks,
          JSON.stringify(score.breakdown),
        ],
      );

      await client.query(
        `INSERT INTO scoring_jobs
         (exam_id,run_id,sheet_id,status,
          attempts,completed_at)
         VALUES ($1,$2,$3,'COMPLETED',1,now())`,
        [examId, runId, sheet.id],
      );

      await client.query(
        `UPDATE answer_sheets SET status='SCORED'
         WHERE id=$1`,
        [sheet.id],
      );

      rawScores.push({
        id: scoreId,
        shiftId: sheet.shift_id as string,
        rawMarks: score.rawMarks,
      });
    }

    const normalised = normaliseScores(rawScores);
    const normalisationId = randomUUID();

    await client.query(
      `INSERT INTO normalisation_versions
       (id,scoring_run_id,version,
        algorithm_version,statistics)
       VALUES ($1,$2,1,'z-score-v1',$3::jsonb)`,
      [normalisationId, runId, JSON.stringify(normalised.statistics)],
    );

    for (const score of normalised.results) {
      await client.query(
        `INSERT INTO normalised_scores
         (score_id,normalisation_version_id,marks)
         VALUES ($1,$2,$3)`,
        [score.id, normalisationId, score.normalisedMarks],
      );
    }

    const completed = await client.query(
      `UPDATE scoring_runs
       SET status='COMPLETED',
           completed_count=expected_count,
           completed_at=now()
       WHERE id=$1
       RETURNING *`,
      [runId],
    );

    const event = {
      eventId: randomUUID(),
      eventType: "normalisation.completed",
      schemaVersion: 1,
      correlationId: randomUUID(),
      occurredAt: new Date().toISOString(),
      source: "evaluation",
      payload: {
        normalisationVersionId: normalisationId,
        scoringRunId: runId,
        examId,
        candidateCount: sheets.rowCount,
      },
    };

    await client.query(
      `INSERT INTO outbox_events
       (id,event_type,schema_version,envelope)
       VALUES ($1,$2,$3,$4::jsonb)`,
      [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
    );

    await client.query("COMMIT");

    return completed.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await database.close();
  }
}
