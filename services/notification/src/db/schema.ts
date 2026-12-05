import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  unique,
  uniqueIndex,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";

export const notificationChannel = pgEnum("notification_channel", ["SMS", "WHATSAPP", "WEBHOOK"]);

export const notificationStatus = pgEnum("notification_status", [
  "PENDING",
  "PROCESSING",
  "ACCEPTED",
  "DELIVERED",
  "UNCERTAIN",
  "FAILED",
  "DEAD_LETTERED",
]);

export const recipientType = pgEnum("recipient_type", ["CANDIDATE", "DEPARTMENT"]);

export const deliveryStatus = pgEnum("delivery_status", [
  "PENDING",
  "ACCEPTED",
  "DELIVERED",
  "FAILED",
  "UNCERTAIN",
]);

export const recipientContacts = pgTable(
  "recipient_contacts",
  {
    candidateId: uuid("candidate_id").primaryKey(),
    phone: text("phone"),
    whatsappNumber: text("whatsapp_number"),
    sourceVersion: integer("source_version").default(1).notNull(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [check("positive_contact_version", sql`${t.sourceVersion} > 0`)],
);

export const departmentWebhooks = pgTable(
  "department_webhooks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    departmentId: text("department_id").notNull(),
    endpoint: text("endpoint").notNull(),
    secretReference: text("secret_reference").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [uniqueIndex("department_webhook_unique").on(t.departmentId)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id").notNull(),
    correlationId: uuid("correlation_id").notNull(),
    recipientType: recipientType("recipient_type").notNull(),
    recipientId: text("recipient_id").notNull(),
    candidateId: uuid("candidate_id").references(() => recipientContacts.candidateId),
    webhookId: uuid("webhook_id").references(() => departmentWebhooks.id),
    notificationType: text("notification_type").notNull(),
    businessReference: text("business_reference").notNull(),
    channel: notificationChannel("channel").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload").notNull(),
    status: notificationStatus("status").default("PENDING").notNull(),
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
    deliveryDeadline: timestamp("delivery_deadline", {
      withTimezone: true,
    }),
    acceptedAt: timestamp("accepted_at", {
      withTimezone: true,
    }),
    deliveredAt: timestamp("delivered_at", {
      withTimezone: true,
    }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("notification_dedupe_unique").on(t.dedupeKey),
    uniqueIndex("recipient_business_notification_unique").on(
      t.recipientType,
      t.recipientId,
      t.notificationType,
      t.businessReference,
      t.channel,
    ),
    index("notification_pending_idx").on(t.status, t.channel, t.nextAttemptAt),
    index("notification_lease_idx").on(t.status, t.leaseExpiresAt),
    index("notification_deadline_idx").on(t.status, t.deliveryDeadline),
    index("notification_recipient_idx").on(t.recipientId, t.status),
    check("notification_attempts_nonnegative", sql`${t.attempts} >= 0`),
    check(
      "valid_notification_recipient",
      sql`(
        ${t.recipientType} = 'CANDIDATE'
        AND ${t.candidateId} IS NOT NULL
        AND ${t.recipientId} = ${t.candidateId}::text
        AND ${t.webhookId} IS NULL
        AND ${t.channel} IN ('SMS', 'WHATSAPP')
      ) OR (
        ${t.recipientType} = 'DEPARTMENT'
        AND ${t.webhookId} IS NOT NULL
        AND ${t.candidateId} IS NULL
        AND ${t.channel} = 'WEBHOOK'
      )`,
    ),
    check(
      "delivered_notification_timestamp",
      sql`${t.status} <> 'DELIVERED'
      OR ${t.deliveredAt} IS NOT NULL`,
    ),
  ],
);

export const deliveryAttempts = pgTable(
  "delivery_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    notificationId: uuid("notification_id")
      .references(() => notifications.id)
      .notNull(),
    attemptNumber: integer("attempt_number").notNull(),
    provider: text("provider").notNull(),
    providerIdempotencyKey: text("provider_idempotency_key").notNull(),
    providerReference: text("provider_reference"),
    status: deliveryStatus("status").default("PENDING").notNull(),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    unique("attempt_notification_reference").on(t.id, t.notificationId),
    uniqueIndex("delivery_attempt_unique").on(t.notificationId, t.attemptNumber),
    index("delivery_provider_reference_idx").on(t.provider, t.providerReference),
    check("positive_delivery_attempt", sql`${t.attemptNumber} > 0`),
  ],
);

export const deliveryReceipts = pgTable(
  "delivery_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    notificationId: uuid("notification_id")
      .references(() => notifications.id)
      .notNull(),
    attemptId: uuid("attempt_id"),
    provider: text("provider").notNull(),
    providerEventId: text("provider_event_id").notNull(),
    providerReference: text("provider_reference"),
    status: deliveryStatus("status").notNull(),
    payload: jsonb("payload").notNull(),
    occurredAt: timestamp("occurred_at", {
      withTimezone: true,
    }).notNull(),
    receivedAt: timestamp("received_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.attemptId, t.notificationId],
      foreignColumns: [deliveryAttempts.id, deliveryAttempts.notificationId],
    }),
    uniqueIndex("provider_receipt_unique").on(t.provider, t.providerEventId),
    index("receipt_notification_idx").on(t.notificationId, t.occurredAt),
  ],
);

export * from "./reliability-schema.js";
