import { createHash, randomUUID } from "node:crypto";
import { createDatabase } from "../db/client.js";

export interface CandidateResult {
  candidateId: string;
  shiftId: string;
  sheetId: string;
  sheetImageHash: string;
  scoreId: string;
  normalisedScoreId: string;
  rawMarks: number;
  normalisedMarks: number;
  wrongCount: number;
  dateOfBirth: string;
  explanation: unknown;
}

export interface PublicationInput {
  examId: string;
  keyVersionId: string;
  scoringRunId: string;
  normalisationVersionId: string;
  revisionNumber: number;
  expectedCount: number;
  publishAt: string;
  reason: string;
  candidates: CandidateResult[];
}

async function verifyPublicationReadiness(input: {
  examId: string;
  keyVersionId: string;
  scoringRunId: string;
  normalisationVersionId: string;
  expectedCount: number;
}) {
  const secret = process.env.INTERNAL_API_SECRET;

  if (!secret) {
    throw new Error("Internal API authentication unavailable");
  }

  const base =
    process.env.EVALUATION_URL ??
    "http://127.0.0.1:3003";

  const params = new URLSearchParams({
    examId: input.examId,
    keyVersionId: input.keyVersionId,
    scoringRunId: input.scoringRunId,
    normalisationVersionId:
      input.normalisationVersionId,
  });

  const response = await fetch(
    `${base}/api/internal/publication-readiness?${params}`,
    {
      headers: {
        "x-internal-secret": secret,
      },
      signal: AbortSignal.timeout(5000),
    },
  );

  if (!response.ok) {
    throw new Error("Unable to verify scoring readiness");
  }

  const result = await response.json();

  if (
    result.ready !== true ||
    result.expected_count !== input.expectedCount
  ) {
    throw new Error(
      "Publication requires complete final-key scores",
    );
  }
}

export async function preparePublication(input: PublicationInput) {
  await verifyPublicationReadiness(input);
  if (input.expectedCount <= 0 || input.candidates.length !== input.expectedCount) {
    throw new Error("Incomplete scoring results");
  }

  if (new Set(input.candidates.map((c) => c.candidateId)).size !== input.expectedCount) {
    throw new Error("Duplicate candidate results");
  }

  const ordered = [...input.candidates].sort((a, b) =>
    a.normalisedMarks === b.normalisedMarks
      ? a.wrongCount - b.wrongCount ||
        a.dateOfBirth.localeCompare(b.dateOfBirth) ||
        a.candidateId.localeCompare(b.candidateId)
      : b.normalisedMarks - a.normalisedMarks,
  );

  const contentHash = createHash("sha256")
    .update(JSON.stringify({ ...input, candidates: ordered }))
    .digest("hex");

  const db = createDatabase();
  const client = await db.pool.connect();

  try {
    await client.query("BEGIN");

    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [input.examId]);

    const existing = await client.query(
      `SELECT * FROM result_revisions
       WHERE exam_id=$1 AND revision_number=$2`,
      [input.examId, input.revisionNumber],
    );

    if (existing.rows[0]) {
      if (existing.rows[0].content_hash !== contentHash) {
        throw new Error("Revision content conflict");
      }

      await client.query("COMMIT");
      return existing.rows[0];
    }

    const revisionId = randomUUID();

    await client.query(
      `INSERT INTO result_revisions
       (id,exam_id,revision_number,key_version_id,
        scoring_run_id,normalisation_version_id,
        reason,status,expected_count,prepared_count,
        content_hash,publish_at)
       VALUES
       ($1,$2,$3,$4,$5,$6,$7,'DRAFT',$8,0,$9,$10)`,
      [
        revisionId,
        input.examId,
        input.revisionNumber,
        input.keyVersionId,
        input.scoringRunId,
        input.normalisationVersionId,
        input.reason,
        input.expectedCount,
        contentHash,
        input.publishAt,
      ],
    );

    for (const [index, candidate] of ordered.entries()) {
      await client.query(
        `INSERT INTO candidate_results
         (revision_id,candidate_id,shift_id,sheet_id,
          sheet_image_hash,score_id,normalised_score_id,
          raw_marks,normalised_marks,wrong_count,
          date_of_birth,score_explanation)
         VALUES
         ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
        [
          revisionId,
          candidate.candidateId,
          candidate.shiftId,
          candidate.sheetId,
          candidate.sheetImageHash,
          candidate.scoreId,
          candidate.normalisedScoreId,
          candidate.rawMarks,
          candidate.normalisedMarks,
          candidate.wrongCount,
          candidate.dateOfBirth,
          JSON.stringify(candidate.explanation),
        ],
      );

      await client.query(
        `INSERT INTO merit_lists
         (revision_id,candidate_id,rank)
         VALUES ($1,$2,$3)`,
        [revisionId, candidate.candidateId, index + 1],
      );
    }

    const prepared = await client.query(
      `UPDATE result_revisions
       SET status='SCHEDULED',
           prepared_count=expected_count
       WHERE id=$1
       RETURNING *`,
      [revisionId],
    );

    await client.query("COMMIT");

    return prepared.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await db.close();
  }
}

export async function activatePublication(revisionId: string, now = new Date()) {
  const db = createDatabase();
  const client = await db.pool.connect();

  try {
    await client.query("BEGIN");

    const lookup = await client.query("SELECT exam_id FROM result_revisions WHERE id=$1", [
      revisionId,
    ]);

    if (!lookup.rows[0]) {
      throw new Error("Revision not found");
    }

    const examId = lookup.rows[0].exam_id;

    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [examId]);

    const result = await client.query(
      `SELECT * FROM result_revisions
       WHERE id=$1 FOR UPDATE`,
      [revisionId],
    );

    const revision = result.rows[0];

    if (revision.status === "PUBLISHED") {
      await client.query("COMMIT");
      return revision;
    }

    if (revision.status !== "SCHEDULED") {
      throw new Error("Revision is not publishable");
    }

    if (new Date(revision.publish_at) > now) {
      throw new Error("Publication time not reached");
    }

    await verifyPublicationReadiness({
      examId,
      keyVersionId: revision.key_version_id,
      scoringRunId: revision.scoring_run_id,
      normalisationVersionId:
        revision.normalisation_version_id,
      expectedCount: revision.expected_count,
    });

    const counts = await client.query(
      `SELECT
        (SELECT count(*) FROM candidate_results
         WHERE revision_id=$1) AS results,
        (SELECT count(*) FROM merit_lists
         WHERE revision_id=$1) AS rankings`,
      [revisionId],
    );

    if (
      Number(counts.rows[0].results) !== revision.expected_count ||
      Number(counts.rows[0].rankings) !== revision.expected_count
    ) {
      throw new Error("Publication is incomplete");
    }

    const previous = await client.query(
      `SELECT id,revision_number FROM result_revisions
       WHERE exam_id=$1 AND status='PUBLISHED'`,
      [examId],
    );

    if (previous.rows[0] && previous.rows[0].revision_number >= revision.revision_number) {
      throw new Error("Cannot publish an older revision");
    }

    await client.query(
      `UPDATE result_revisions
       SET status='SUPERSEDED'
       WHERE exam_id=$1 AND status='PUBLISHED'`,
      [examId],
    );

    const published = await client.query(
      `UPDATE result_revisions
       SET status='PUBLISHED', published_at=$2
       WHERE id=$1 RETURNING *`,
      [revisionId, now],
    );

    await client.query(
      `INSERT INTO publication_heads
       (exam_id,active_revision_id,updated_at)
       VALUES ($1,$2,$3)
       ON CONFLICT (exam_id) DO UPDATE
       SET active_revision_id=EXCLUDED.active_revision_id,
           updated_at=EXCLUDED.updated_at`,
      [examId, revisionId, now],
    );

    const event = {
      eventId: randomUUID(),
      eventType: "result.published",
      schemaVersion: 1,
      correlationId: randomUUID(),
      occurredAt: now.toISOString(),
      source: "publication",
      payload: {
        revisionId,
        examId,
        revisionNumber: revision.revision_number,
        publishedAt: now.toISOString(),
        candidateCount: revision.expected_count,
      },
    };

    await client.query(
      `INSERT INTO outbox_events
       (id,event_type,schema_version,envelope)
       VALUES ($1,$2,$3,$4::jsonb)`,
      [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
    );

    await client.query("COMMIT");

    return published.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await db.close();
  }
}

