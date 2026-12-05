import { createHash, randomUUID } from "node:crypto";
import { createDatabase } from "../db/client.js";
import { allocateSeats, type Candidate, type Seat } from "./allocator.js";

let database: ReturnType<typeof createDatabase> | undefined;

export async function runAllocation(examId: string) {
  database ??= createDatabase();

  const client = await database.pool.connect();

  try {
    await client.query("BEGIN");

    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [examId]);

    const candidateRows = await client.query(
      `SELECT *
       FROM eligible_candidates
       WHERE exam_id = $1 AND eligible = true
       ORDER BY candidate_id`,
      [examId],
    );

    const seatRows = await client.query(
      `SELECT s.*, c.district_id
       FROM seats s
       JOIN centres c ON c.id = s.centre_id
       WHERE s.exam_id = $1
       AND s.enabled = true
       AND c.status = 'ACTIVE'
       ORDER BY s.id`,
      [examId],
    );

    const candidates: Candidate[] = candidateRows.rows.map((row) => ({
      id: row.candidate_id,
      applicationTime: new Date(row.application_time).toISOString(),
      districtPreferences: row.district_preferences,
      requiresAccessibleSeat: row.requires_accessible_seat,
      requiresScribe: row.requires_scribe,
    }));

    const seats: Seat[] = seatRows.rows.map((row) => ({
      id: row.id,
      centreId: row.centre_id,
      districtId: row.district_id,
      shiftId: row.shift_id,
      accessible: row.accessible,
      scribeSupported: row.scribe_supported,
    }));

    if (candidates.length === 0) {
      throw new Error("No eligible candidates");
    }

    const inputHash = createHash("sha256")
      .update(JSON.stringify({ candidates, seats }))
      .digest("hex");

    const previous = await client.query(
      `SELECT * FROM allocation_runs
       WHERE exam_id = $1
       AND input_hash = $2
       AND algorithm_version = 'v1'
       AND seed = 42
       AND status = 'COMPLETED'`,
      [examId, inputHash],
    );

    if (previous.rows[0]) {
      await client.query("COMMIT");
      return previous.rows[0];
    }

    const active = await client.query(
      `SELECT id FROM allocations
       WHERE exam_id = $1
       AND status = 'ACTIVE'
       LIMIT 1`,
      [examId],
    );

    if (active.rowCount) {
      throw new Error("Existing allocations require a reallocation workflow");
    }

    const result = allocateSeats(candidates, seats);

    if (result.unallocated.length > 0) {
      throw new Error(`Allocation incomplete: ${result.unallocated.length} unallocated`);
    }

    const runId = randomUUID();

    await client.query(
      `INSERT INTO allocation_runs
       (id, exam_id, input_hash, seed,
        algorithm_version, status,
        expected_candidates, allocated_candidates)
       VALUES ($1, $2, $3, 42, 'v1',
               'RUNNING', $4, 0)`,
      [runId, examId, inputHash, candidates.length],
    );

    const batchSize = 5000;

    for (let offset = 0; offset < result.assignments.length; offset += batchSize) {
      const batch = result.assignments.slice(offset, offset + batchSize);

      await client.query(
        `INSERT INTO allocations
         (candidate_id, exam_id, seat_id, run_id, status)
         SELECT x.candidate_id, $1, x.seat_id, $2, 'ACTIVE'
         FROM jsonb_to_recordset($3::jsonb)
         AS x(candidate_id uuid, seat_id uuid)`,
        [
          examId,
          runId,
          JSON.stringify(
            batch.map((item) => ({
              candidate_id: item.candidateId,
              seat_id: item.seatId,
            })),
          ),
        ],
      );
    }

    const completed = await client.query(
      `UPDATE allocation_runs
       SET status = 'COMPLETED',
           allocated_candidates = $2,
           completed_at = now()
       WHERE id = $1
       RETURNING *`,
      [runId, result.assignments.length],
    );

    const event = {
      eventId: randomUUID(),
      eventType: "allocation.completed",
      schemaVersion: 1,
      correlationId: randomUUID(),
      occurredAt: new Date().toISOString(),
      source: "exam-operations",
      payload: {
        runId,
        examId,
        allocatedCount: result.assignments.length,
        inputHash,
      },
    };

    await client.query(
      `INSERT INTO outbox_events
       (id, event_type, schema_version, envelope)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
    );

    await client.query("COMMIT");

    return completed.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
