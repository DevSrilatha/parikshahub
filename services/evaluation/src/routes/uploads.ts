import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { verifyToken } from "@parikshahub/packages-contracts";
import { createDatabase } from "../db/client.js";

export const uploadRouter = Router();

let database: ReturnType<typeof createDatabase> | undefined;

function pool() {
  database ??= createDatabase();
  return database.pool;
}

const storage = resolve(process.env.SCAN_STORAGE_DIRECTORY ?? "./generated/scans");

const uuid = z.string().uuid();
const checksum = z.string().regex(/^[a-f0-9]{64}$/);

function hash(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

class UploadError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function hub(req: Request): string {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    throw new UploadError(401, "Authentication required");
  }

  try {
    const claims = verifyToken(header.slice(7));

    if (claims.role !== "SCANNING_HUB" || !claims.hubId) {
      throw new UploadError(403, "Scanning hub access required");
    }

    return claims.hubId;
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError(401, "Invalid token");
  }
}

function route(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

const sheetSchema = z.object({
  candidateId: uuid,
  shiftId: uuid,
  imageHash: checksum,
  objectKey: z.string().min(1).max(500),
  answers: z.array(z.enum(["A", "B", "C", "D"]).nullable()).length(150),
});

const partSchema = z.array(sheetSchema).min(1).max(1000);

uploadRouter.post(
  "/uploads",
  route(async (req, res) => {
    const hubId = hub(req);

    const data = z
      .object({
        examId: uuid,
        batchKey: z.string().min(1).max(200),
        expectedParts: z.number().int().positive().max(10000),
        expectedSheets: z.number().int().positive(),
        manifestHash: checksum,
      })
      .parse(req.body);

    const result = await pool().query(
      `INSERT INTO upload_sessions
     (exam_id, hub_id, batch_key, expected_parts,
      expected_sheets, manifest_hash)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (exam_id, hub_id, batch_key)
     DO NOTHING
     RETURNING *`,
      [
        data.examId,
        hubId,
        data.batchKey,
        data.expectedParts,
        data.expectedSheets,
        data.manifestHash,
      ],
    );

    const existing =
      result.rows[0] ??
      (
        await pool().query(
          `SELECT * FROM upload_sessions
       WHERE exam_id=$1 AND hub_id=$2 AND batch_key=$3`,
          [data.examId, hubId, data.batchKey],
        )
      ).rows[0];

    if (
      existing.manifest_hash !== data.manifestHash ||
      existing.expected_parts !== data.expectedParts ||
      existing.expected_sheets !== data.expectedSheets
    ) {
      throw new UploadError(409, "Batch metadata conflict");
    }

    res.status(result.rowCount ? 201 : 200).json(existing);
  }),
);

uploadRouter.put(
  "/uploads/:id/parts/:number",
  route(async (req, res) => {
    const hubId = hub(req);
    const sessionId = uuid.parse(req.params.id);
    const partNumber = z.coerce.number().int().positive().parse(req.params.number);

    const data = z
      .object({
        checksum,
        content: z.string().min(1).max(5000000),
      })
      .parse(req.body);

    const bytes = Buffer.from(data.content, "base64");

    if (hash(bytes) !== data.checksum) {
      throw new UploadError(400, "Checksum mismatch");
    }

    partSchema.parse(JSON.parse(bytes.toString("utf8")));

    const client = await pool().connect();

    try {
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT * FROM upload_sessions
         WHERE id=$1 AND hub_id=$2
         FOR UPDATE`,
        [sessionId, hubId],
      );

      const session = result.rows[0];

      if (!session) {
        throw new UploadError(404, "Upload not found");
      }

      if (partNumber > session.expected_parts) {
        throw new UploadError(400, "Invalid part number");
      }

      const existing = await client.query(
        `SELECT * FROM upload_parts
         WHERE session_id=$1 AND part_number=$2`,
        [sessionId, partNumber],
      );

      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== data.checksum) {
          throw new UploadError(409, "Part checksum conflict");
        }

        await client.query("COMMIT");

        res.json({ duplicate: true, partNumber });
        return;
      }

      if (session.status !== "UPLOADING") {
        throw new UploadError(409, "Upload already closed");
      }

      await mkdir(storage, { recursive: true });

      const objectKey = `${sessionId}-${partNumber}-${data.checksum}.json`;

      await writeFile(resolve(storage, objectKey), bytes);

      await client.query(
        `INSERT INTO upload_parts
         (session_id, part_number, checksum, object_key, size_bytes)
         VALUES ($1,$2,$3,$4,$5)`,
        [sessionId, partNumber, data.checksum, objectKey, bytes.length],
      );

      await client.query("COMMIT");

      res.status(201).json({
        duplicate: false,
        partNumber,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

uploadRouter.get(
  "/uploads/:id",
  route(async (req, res) => {
    const hubId = hub(req);
    const sessionId = uuid.parse(req.params.id);

    const result = await pool().query(
      `SELECT * FROM upload_sessions
     WHERE id=$1 AND hub_id=$2`,
      [sessionId, hubId],
    );

    const session = result.rows[0];

    if (!session) {
      throw new UploadError(404, "Upload not found");
    }

    const parts = await pool().query(
      `SELECT part_number FROM upload_parts
     WHERE session_id=$1 ORDER BY part_number`,
      [sessionId],
    );

    const received = parts.rows.map((row) => row.part_number);
    const receivedSet = new Set(received);

    const missing = Array.from({ length: session.expected_parts }, (_, i) => i + 1).filter(
      (number) => !receivedSet.has(number),
    );

    res.json({
      sessionId,
      status: session.status,
      received,
      missing,
    });
  }),
);

uploadRouter.post(
  "/uploads/:id/complete",
  route(async (req, res) => {
    const hubId = hub(req);
    const sessionId = uuid.parse(req.params.id);
    const client = await pool().connect();

    try {
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT * FROM upload_sessions
         WHERE id=$1 AND hub_id=$2 FOR UPDATE`,
        [sessionId, hubId],
      );

      const session = result.rows[0];

      if (!session) {
        throw new UploadError(404, "Upload not found");
      }

      if (session.status === "COMPLETED") {
        await client.query("COMMIT");
        res.json({ status: "COMPLETED", duplicate: true });
        return;
      }

      if (session.status !== "UPLOADING") {
        throw new UploadError(409, "Upload is closed");
      }

      const parts = await client.query(
        `SELECT * FROM upload_parts
         WHERE session_id=$1 ORDER BY part_number`,
        [sessionId],
      );

      if (parts.rowCount !== session.expected_parts) {
        throw new UploadError(409, "Missing upload parts");
      }

      const manifest = hash(parts.rows.map((part) => part.checksum).join(":"));

      if (manifest !== session.manifest_hash) {
        throw new UploadError(409, "Manifest checksum mismatch");
      }

      let inserted = 0;
      let duplicates = 0;
      let conflicts = 0;
      let total = 0;

      for (const part of parts.rows) {
        const bytes = await readFile(resolve(storage, part.object_key));

        if (hash(bytes) !== part.checksum) {
          throw new UploadError(409, "Stored part corrupted");
        }

        const sheets = partSchema.parse(JSON.parse(bytes.toString("utf8")));

        for (const sheet of sheets) {
          total++;

          const created = await client.query(
            `INSERT INTO answer_sheets
             (exam_id, candidate_id, shift_id, session_id,
              image_hash, object_key, extracted_answers, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,'UPLOADED')
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [
              session.exam_id,
              sheet.candidateId,
              sheet.shiftId,
              sessionId,
              sheet.imageHash,
              sheet.objectKey,
              JSON.stringify(sheet.answers),
            ],
          );

          if (created.rowCount === 1) {
            inserted++;
            continue;
          }

          const existing = await client.query(
            `SELECT * FROM answer_sheets
             WHERE exam_id=$1
             AND (candidate_id=$2 OR image_hash=$3)
             ORDER BY (candidate_id=$2) DESC
             LIMIT 1`,
            [session.exam_id, sheet.candidateId, sheet.imageHash],
          );

          const original = existing.rows[0];

          if (!original) {
            throw new Error("Conflicting sheet not found");
          }

          if (
            original.candidate_id === sheet.candidateId &&
            original.image_hash === sheet.imageHash &&
            original.shift_id === sheet.shiftId &&
            JSON.stringify(original.extracted_answers) === JSON.stringify(sheet.answers)
          ) {
            duplicates++;
            continue;
          }

          await client.query(
            `INSERT INTO sheet_conflicts
             (sheet_id, incoming_image_hash,
              incoming_object_key, reason)
             VALUES ($1,$2,$3,$4)
             ON CONFLICT DO NOTHING`,
            [original.id, sheet.imageHash, sheet.objectKey, "Conflicting candidate or sheet data"],
          );

          conflicts++;
        }
      }

      if (total !== session.expected_sheets) {
        throw new UploadError(409, "Sheet count mismatch");
      }

      await client.query(
        `UPDATE upload_sessions
         SET status='COMPLETED', completed_at=now()
         WHERE id=$1`,
        [sessionId],
      );

      const event = {
        eventId: randomUUID(),
        eventType: "scan.upload.completed",
        schemaVersion: 1,
        correlationId: randomUUID(),
        occurredAt: new Date().toISOString(),
        source: "evaluation",
        payload: {
          sessionId,
          examId: session.exam_id,
          hubId,
          manifestHash: manifest,
        },
      };

      await client.query(
        `INSERT INTO outbox_events
         (id,event_type,schema_version,envelope)
         VALUES ($1,$2,$3,$4::jsonb)`,
        [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
      );

      await client.query("COMMIT");

      res.json({
        status: "COMPLETED",
        inserted,
        duplicates,
        conflicts,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

uploadRouter.get(
  "/internal/publication-readiness",
  route(async (req, res) => {
    const secret = process.env.INTERNAL_API_SECRET;

    if (
      !secret ||
      req.header("x-internal-secret") !== secret
    ) {
      throw new UploadError(403, "Access denied");
    }

    const data = z.object({
      examId: uuid,
      keyVersionId: uuid,
      scoringRunId: uuid,
      normalisationVersionId: uuid,
    }).parse(req.query);

    const result = await pool().query(
      `SELECT
         k.status AS key_status,
         k.reason,
         sr.status AS run_status,
         sr.expected_count,
         sr.completed_count,
         (
           SELECT COUNT(*)::int
           FROM scores sc
           WHERE sc.key_version_id=k.id
         ) AS score_count,
         (
           SELECT COUNT(*)::int
           FROM normalised_scores ns
           JOIN scores sc ON sc.id=ns.score_id
           WHERE ns.normalisation_version_id=nv.id
           AND sc.key_version_id=k.id
         ) AS normalised_count,
         (
           SELECT COUNT(*)::int
           FROM attendance a
           WHERE a.exam_id=k.exam_id
           AND a.status='PRESENT'
         ) AS attendance_count
       FROM answer_key_versions k
       JOIN scoring_runs sr
         ON sr.key_version_id=k.id
         AND sr.exam_id=k.exam_id
       JOIN normalisation_versions nv
         ON nv.scoring_run_id=sr.id
       WHERE k.exam_id=$1
       AND k.id=$2
       AND sr.id=$3
       AND nv.id=$4`,
      [
        data.examId,
        data.keyVersionId,
        data.scoringRunId,
        data.normalisationVersionId,
      ],
    );

    const row = result.rows[0];

    if (!row) {
      throw new UploadError(
        409, "Scoring references do not match",
      );
    }

    const ready =
      row.key_status === "FINAL" &&
      row.run_status === "COMPLETED" &&
      row.expected_count > 0 &&
      row.expected_count === row.completed_count &&
      row.expected_count === row.score_count &&
      row.expected_count === row.normalised_count &&
      row.expected_count === row.attendance_count;

    res.json({
      ready,
      ...row,
    });
  }),
);

uploadRouter.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof UploadError) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (error instanceof z.ZodError || error instanceof SyntaxError) {
    res.status(400).json({ error: "INVALID_UPLOAD_DATA" });
    return;
  }

  console.error("Upload operation failed");
  res.status(500).json({ error: "UPLOAD_FAILED" });
});

