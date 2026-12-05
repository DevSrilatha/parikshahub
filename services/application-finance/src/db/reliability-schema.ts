import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  index,
  primaryKey,
  check,
} from "drizzle-orm/pg-core";

export const outboxStatus = pgEnum("outbox_status", [
  "PENDING",
  "PROCESSING",
  "PUBLISHED",
  "FAILED",
]);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").primaryKey(),
    eventType: text("event_type").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    envelope: jsonb("envelope").notNull(),
    status: outboxStatus("status").default("PENDING").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    claimToken: uuid("claim_token"),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
    }),
    nextAttemptAt: timestamp("next_attempt_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    publishedAt: timestamp("published_at", {
      withTimezone: true,
    }),
    lastError: text("last_error"),
  },
  (table) => [
    index("outbox_pending_idx").on(table.status, table.nextAttemptAt),
    index("outbox_lease_idx").on(table.status, table.leaseExpiresAt),
    check("outbox_attempts_nonnegative", sql`${table.attempts} >= 0`),
  ],
);

export const processedEvents = pgTable(
  "processed_events",
  {
    eventId: uuid("event_id").notNull(),
    consumerName: text("consumer_name").notNull(),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.consumerName, table.eventId],
    }),
  ],
);
