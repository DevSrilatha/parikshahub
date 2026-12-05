import { randomUUID } from "node:crypto";
import { mkdir, rename, unlink } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { resolve } from "node:path";
import { finished } from "node:stream/promises";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { createDatabase } from "../db/client.js";

let database: ReturnType<typeof createDatabase> | undefined;

function pool() {
  database ??= createDatabase();
  return database.pool;
}

const directory = resolve(process.env.ADMIT_CARD_DIRECTORY ?? "./generated/admit-cards");

export async function planAdmitCards(examId: string) {
  const client = await pool().connect();

  try {
    await client.query("BEGIN");

    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [examId]);

    const result = await client.query(
      `INSERT INTO admit_cards
       (candidate_id, exam_id, allocation_id,
        photo_version_id, version, status)
       SELECT
         a.candidate_id,
         a.exam_id,
         a.id,
         p.id,
         1,
         'QUEUED'
       FROM allocations a
       JOIN LATERAL (
         SELECT id
         FROM photo_versions
         WHERE candidate_id = a.candidate_id
         ORDER BY version DESC
         LIMIT 1
       ) p ON true
       WHERE a.exam_id = $1
       AND a.status = 'ACTIVE'
       AND NOT EXISTS (
         SELECT 1 FROM admit_cards ac
         WHERE ac.exam_id = a.exam_id
         AND ac.candidate_id = a.candidate_id
       )
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [examId],
    );

    await client.query(
      `INSERT INTO admit_card_jobs
       (card_id, priority, status)
       SELECT id, 'BULK', 'PENDING'
       FROM admit_cards
       WHERE exam_id = $1
       AND status = 'QUEUED'
       ON CONFLICT DO NOTHING`,
      [examId],
    );

    await client.query("COMMIT");

    return { created: result.rowCount };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function claimAdmitCardJob() {
  const token = randomUUID();

  const result = await pool().query(
    `WITH pending AS (
       SELECT id
       FROM admit_card_jobs
       WHERE (
         status IN ('PENDING', 'FAILED')
         AND next_attempt_at <= now()
       ) OR (
         status = 'PROCESSING'
         AND lease_expires_at <= now()
       )
       ORDER BY
         CASE WHEN priority = 'URGENT' THEN 0 ELSE 1 END,
         created_at
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE admit_card_jobs j
     SET status = 'PROCESSING',
         claim_token = $1,
         lease_expires_at = now() + interval '30 seconds',
         attempts = attempts + 1
     FROM pending
     WHERE j.id = pending.id
     RETURNING j.*`,
    [token],
  );

  return result.rows[0] ?? null;
}

export async function processAdmitCardJob(jobId: string, cardId: string, claimToken: string) {
  const result = await pool().query(
    `SELECT
       ac.*,
       ec.candidate_name,
       c.name AS centre_name,
       c.address AS centre_address,
       s.seat_number,
       sh.shift_number,
       sh.starts_at,
       sh.ends_at
     FROM admit_cards ac
     JOIN allocations a ON a.id = ac.allocation_id
     JOIN eligible_candidates ec
       ON ec.candidate_id = ac.candidate_id
       AND ec.exam_id = ac.exam_id
     JOIN seats s ON s.id = a.seat_id
     JOIN centres c ON c.id = s.centre_id
     JOIN shifts sh ON sh.id = s.shift_id
     WHERE ac.id = $1
     AND ac.status IN ('QUEUED', 'GENERATING', 'FAILED')
     AND a.status = 'ACTIVE'`,
    [cardId],
  );

  const card = result.rows[0];

  if (!card) {
    throw new Error("Admit card is unavailable");
  }

  await mkdir(directory, { recursive: true });

  const filename = `${cardId}-${claimToken}.pdf`;
  const destination = resolve(directory, filename);
  const temporary = `${destination}.tmp`;

  const qr = await QRCode.toBuffer(
    `${process.env.PUBLIC_API_URL ?? "http://localhost:3002"}/api/admit-cards/verify/${card.qr_token}`,
  );

  const doc = new PDFDocument({
    size: "A4",
    margin: 50,
  });

  const output = createWriteStream(temporary);
  const completion = finished(output);

  doc.pipe(output);

  doc.fontSize(24).text("PARIKSHAHUB", {
    align: "center",
  });

  doc.moveDown();
  doc.fontSize(18).text("EXAMINATION ADMIT CARD", {
    align: "center",
  });

  doc.moveDown(2);
  doc.fontSize(12);

  doc.text(`Candidate: ${card.candidate_name}`);
  doc.text(`Candidate ID: ${card.candidate_id}`);
  doc.text(`Centre: ${card.centre_name}`);
  doc.text(`Address: ${card.centre_address}`);
  doc.text(`Seat number: ${card.seat_number}`);
  doc.text(`Shift: ${card.shift_number}`);
  doc.text(`Start: ${new Date(card.starts_at).toISOString()}`);
  doc.text(`End: ${new Date(card.ends_at).toISOString()}`);
  doc.text(`Card version: ${card.version}`);

  doc.moveDown();
  doc.image(qr, { width: 120 });

  doc.moveDown();
  doc
    .fontSize(10)
    .text("Present this admit card and valid identification at the examination centre.");

  doc.end();

  await completion;
  await rename(temporary, destination);

  const client = await pool().connect();

  try {
    await client.query("BEGIN");

    const ownership = await client.query(
      `UPDATE admit_card_jobs
       SET status = 'COMPLETED',
           completed_at = now(),
           claim_token = NULL,
           lease_expires_at = NULL
       WHERE id = $1
       AND claim_token = $2
       AND status = 'PROCESSING'
       RETURNING id`,
      [jobId, claimToken],
    );

    if (ownership.rowCount !== 1) {
      throw new Error("Worker lease lost");
    }

    const updated = await client.query(
      `UPDATE admit_cards
       SET status = 'READY',
           object_key = $2,
           generated_at = now()
       WHERE id = $1
       AND status IN ('QUEUED', 'GENERATING', 'FAILED')
       RETURNING id`,
      [cardId, filename],
    );

    if (updated.rowCount !== 1) {
      throw new Error("Admit card no longer active");
    }

    const event = {
      eventId: randomUUID(),
      eventType: "admit_card.ready",
      schemaVersion: 1,
      occurredAt: new Date().toISOString(),
      correlationId: randomUUID(),
      source: "exam-operations",
      payload: {
        cardId,
        candidateId: card.candidate_id,
        examId: card.exam_id,
        cardVersion: card.version,
      },
    };

    await client.query(
      `INSERT INTO outbox_events
       (id, event_type, schema_version, envelope)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
    );

    await client.query("COMMIT");

    return { cardId, filename, status: "READY" };
  } catch (error) {
    await client.query("ROLLBACK");
    await unlink(destination).catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function failAdmitCardJob(jobId: string, token: string, message: string) {
  await pool().query(
    `UPDATE admit_card_jobs
     SET status = 'FAILED',
         last_error = $3,
         claim_token = NULL,
         lease_expires_at = NULL,
         next_attempt_at = now() + interval '5 seconds'
     WHERE id = $1 AND claim_token = $2`,
    [jobId, token, message.slice(0, 500)],
  );
}
