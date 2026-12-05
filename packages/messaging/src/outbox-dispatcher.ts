import type { Pool } from "pg";

import {
  claimOutboxEvents,
  markOutboxPublished,
  markOutboxFailed,
  type PersistableEvent,
} from "./postgres-reliability.js";

import { resolveRoutingKey } from "./topology.js";

export type ConfirmedPublisher = (routingKey: string, event: PersistableEvent) => Promise<void>;

export async function dispatchOutboxBatch(
  pool: Pool,
  publish: ConfirmedPublisher,
  batchSize = 100,
  now = new Date(),
) {
  const events = await claimOutboxEvents(pool, batchSize, 30000, now);

  let published = 0;
  let failed = 0;
  let leaseLost = 0;

  for (const record of events) {
    try {
      const routingKey = resolveRoutingKey(record.envelope.eventType, record.envelope.payload);

      await publish(routingKey, record.envelope);

      const updated = await markOutboxPublished(pool, record.id, record.claim_token);

      if (updated) {
        published++;
      } else {
        leaseLost++;
      }
    } catch (error) {
      const delay = Math.min(60000, 1000 * 2 ** Math.min(record.attempts, 6));

      const updated = await markOutboxFailed(
        pool,
        record.id,
        record.claim_token,
        error instanceof Error ? error.name : "Publish failed",
        new Date(Date.now() + delay),
      );

      if (updated) {
        failed++;
      } else {
        leaseLost++;
      }
    }
  }

  return {
    claimed: events.length,
    published,
    failed,
    leaseLost,
  };
}
