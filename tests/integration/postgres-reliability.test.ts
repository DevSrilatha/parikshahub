import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { Pool } from "pg";

import { describe, expect, it, afterAll } from "vitest";

import {
  withTransaction,
  enqueueOutboxEvent,
  claimOutboxEvents,
  markOutboxPublished,
  processDatabaseEvent,
} from "../../packages/messaging/src/postgres-reliability.js";

config();

const pool = new Pool({
  connectionString: process.env.APPLICATION_FINANCE_DATABASE_URL,
});

const testIds: string[] = [];

function newEvent() {
  const eventId = randomUUID();
  testIds.push(eventId);

  return {
    eventId,
    eventType: "test.reliability",
    schemaVersion: 1,
    occurredAt: new Date().toISOString(),
    correlationId: randomUUID(),
    source: "integration-test",
    payload: {},
  };
}

afterAll(async () => {
  await pool.query("DELETE FROM processed_events WHERE event_id = ANY($1::uuid[])", [testIds]);

  await pool.query("DELETE FROM outbox_events WHERE id = ANY($1::uuid[])", [testIds]);

  await pool.end();
});

describe("Persistent PostgreSQL reliability", () => {
  it("persists an outbox event atomically", async () => {
    const event = newEvent();

    await withTransaction(pool, async (client) => {
      await enqueueOutboxEvent(client, event);
    });

    const result = await pool.query("SELECT status FROM outbox_events WHERE id = $1", [
      event.eventId,
    ]);

    expect(result.rows[0]?.status).toBe("PENDING");
  });

  it("rolls back outbox events on business failure", async () => {
    const event = newEvent();

    await expect(
      withTransaction(pool, async (client) => {
        await enqueueOutboxEvent(client, event);
        throw new Error("Simulated business failure");
      }),
    ).rejects.toThrow();

    const result = await pool.query("SELECT id FROM outbox_events WHERE id = $1", [event.eventId]);

    expect(result.rowCount).toBe(0);
  });

  it("processes duplicate events only once", async () => {
    const event = newEvent();
    let executions = 0;

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        processDatabaseEvent(pool, "test-consumer", event.eventId, async () => {
          executions++;
        }),
      ),
    );

    expect(executions).toBe(1);
    expect(results.filter((result) => result === "PROCESSED")).toHaveLength(1);
  });

  it("allows retry after consumer rollback", async () => {
    const event = newEvent();

    await expect(
      processDatabaseEvent(pool, "test-consumer", event.eventId, async () => {
        throw new Error("Simulated worker crash");
      }),
    ).rejects.toThrow();

    const result = await processDatabaseEvent(pool, "test-consumer", event.eventId, async () => {});

    expect(result).toBe("PROCESSED");
  });

  it("prevents simultaneous ownership of claimed events", async () => {
    const event = newEvent();

    await withTransaction(pool, async (client) => {
      await enqueueOutboxEvent(client, event);
    });

    const [first, second] = await Promise.all([
      claimOutboxEvents(pool, 100),
      claimOutboxEvents(pool, 100),
    ]);

    const firstIds = new Set(first.map((row) => row.id));

    expect(second.some((row) => firstIds.has(row.id))).toBe(false);

    const claimed = [...first, ...second].find((row) => row.id === event.eventId);

    expect(claimed).toBeDefined();

    if (!claimed) {
      throw new Error("Test event was not claimed");
    }

    expect(await markOutboxPublished(pool, claimed.id, randomUUID())).toBe(false);

    expect(await markOutboxPublished(pool, claimed.id, claimed.claim_token)).toBe(true);
  });
});
