import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

export interface PersistableEvent {
  eventId: string;
  eventType: string;
  schemaVersion: number;
  payload: Record<string, unknown>;
}

export interface ClaimedEvent {
  id: string;
  envelope: PersistableEvent;
  claim_token: string;
  attempts: number;
}

export async function withTransaction<T>(
  pool: Pool,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await operation(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function enqueueOutboxEvent(
  client: PoolClient,
  event: PersistableEvent,
): Promise<void> {
  await client.query(
    `INSERT INTO outbox_events
      (id, event_type, schema_version, envelope)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [event.eventId, event.eventType, event.schemaVersion, JSON.stringify(event)],
  );
}

export async function claimOutboxEvents(
  pool: Pool,
  limit = 100,
  leaseMs = 30000,
  now = new Date(),
): Promise<ClaimedEvent[]> {
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new Error("Invalid outbox batch size");
  }

  if (!Number.isFinite(leaseMs) || leaseMs <= 0) {
    throw new Error("Invalid lease duration");
  }

  const claimToken = randomUUID();
  const leaseExpiry = new Date(now.getTime() + leaseMs);

  const result = await pool.query<ClaimedEvent>(
    `WITH pending AS (
       SELECT id
       FROM outbox_events
       WHERE (
         status IN ('PENDING', 'FAILED')
         AND next_attempt_at <= $1
       ) OR (
         status = 'PROCESSING'
         AND lease_expires_at <= $1
       )
       ORDER BY created_at, id
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     UPDATE outbox_events AS e
     SET status = 'PROCESSING',
         claim_token = $3,
         lease_expires_at = $4,
         attempts = attempts + 1
     FROM pending
     WHERE e.id = pending.id
     RETURNING e.id, e.envelope,
               e.claim_token, e.attempts`,
    [now, limit, claimToken, leaseExpiry],
  );

  return result.rows;
}

export async function markOutboxPublished(
  pool: Pool,
  id: string,
  claimToken: string,
  now = new Date(),
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE outbox_events
     SET status = 'PUBLISHED',
         published_at = $3,
         claim_token = NULL,
         lease_expires_at = NULL,
         last_error = NULL
     WHERE id = $1
       AND claim_token = $2
       AND status = 'PROCESSING'`,
    [id, claimToken, now],
  );

  return result.rowCount === 1;
}

export async function markOutboxFailed(
  pool: Pool,
  id: string,
  claimToken: string,
  error: string,
  nextAttemptAt: Date,
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE outbox_events
     SET status = 'FAILED',
         last_error = $3,
         next_attempt_at = $4,
         claim_token = NULL,
         lease_expires_at = NULL
     WHERE id = $1
       AND claim_token = $2
       AND status = 'PROCESSING'`,
    [id, claimToken, error.slice(0, 1000), nextAttemptAt],
  );

  return result.rowCount === 1;
}

export async function processDatabaseEvent(
  pool: Pool,
  consumerName: string,
  eventId: string,
  handler: (client: PoolClient) => Promise<void>,
): Promise<"PROCESSED" | "DUPLICATE"> {
  return withTransaction(pool, async (client) => {
    const result = await client.query(
      `INSERT INTO processed_events
         (consumer_name, event_id)
       VALUES ($1, $2)
       ON CONFLICT (consumer_name, event_id)
       DO NOTHING
       RETURNING event_id`,
      [consumerName, eventId],
    );

    if (result.rowCount === 0) {
      return "DUPLICATE";
    }

    await handler(client);

    return "PROCESSED";
  });
}
