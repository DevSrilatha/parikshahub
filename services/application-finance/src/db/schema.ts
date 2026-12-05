import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";

export const applicationStatus = pgEnum("application_status", [
  "DRAFT",
  "SUBMITTED",
  "FEE_PENDING",
  "FEE_CONFIRMED",
  "WAIVED",
  "ELIGIBLE",
  "WITHDRAWN",
]);

export const paymentPurpose = pgEnum("payment_purpose", ["EXAM_FEE", "OBJECTION_FEE"]);

export const paymentStatus = pgEnum("payment_status", [
  "INITIATED",
  "PENDING",
  "UNCERTAIN",
  "CONFIRMED",
  "FAILED",
]);

export const objectionStatus = pgEnum("objection_status", [
  "DRAFT",
  "PAYMENT_PENDING",
  "SUBMITTED",
  "UNDER_REVIEW",
  "UPHELD",
  "REJECTED",
]);

export const refundStatus = pgEnum("refund_status", [
  "PENDING",
  "PROCESSING",
  "UNCERTAIN",
  "REFUNDED",
  "FAILED",
]);

export const candidates = pgTable(
  "candidates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 255 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    dateOfBirth: date("date_of_birth").notNull(),
    phone: varchar("phone", { length: 20 }),
    photoObjectKey: text("photo_object_key"),
    photoVersion: integer("photo_version").default(0).notNull(),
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
  (table) => [uniqueIndex("candidate_email_unique").on(sql`lower(${table.email})`)],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    candidateId: uuid("candidate_id")
      .references(() => candidates.id)
      .notNull(),
    examId: uuid("exam_id").notNull(),
    districtPreferences: text("district_preferences").array().notNull(),
    requiresAccessibleSeat: boolean("requires_accessible_seat").default(false).notNull(),
    requiresScribe: boolean("requires_scribe").default(false).notNull(),
    feeWaiverApproved: boolean("fee_waiver_approved").default(false).notNull(),
    status: applicationStatus("status").default("DRAFT").notNull(),
    submittedAt: timestamp("submitted_at", {
      withTimezone: true,
    }),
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
  (table) => [
    uniqueIndex("candidate_exam_unique").on(table.candidateId, table.examId),
    index("application_status_idx").on(table.examId, table.status),
    check(
      "three_district_preferences",
      sql`cardinality(${table.districtPreferences}) = 3
          AND ${table.districtPreferences}[1] IS NOT NULL
          AND ${table.districtPreferences}[2] IS NOT NULL
          AND ${table.districtPreferences}[3] IS NOT NULL
          AND ${table.districtPreferences}[1] <> ${table.districtPreferences}[2]
          AND ${table.districtPreferences}[1] <> ${table.districtPreferences}[3]
          AND ${table.districtPreferences}[2] <> ${table.districtPreferences}[3]`,
    ),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .references(() => applications.id)
      .notNull(),
    purpose: paymentPurpose("purpose").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    currency: varchar("currency", { length: 3 }).default("INR").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    gatewayReference: text("gateway_reference"),
    status: paymentStatus("status").default("INITIATED").notNull(),
    confirmedAt: timestamp("confirmed_at", {
      withTimezone: true,
    }),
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
  (table) => [
    uniqueIndex("payment_idempotency_unique").on(table.idempotencyKey),
    uniqueIndex("gateway_reference_unique").on(table.gatewayReference),
    uniqueIndex("one_exam_fee_per_application")
      .on(table.applicationId)
      .where(sql`${table.purpose} = 'EXAM_FEE'`),
    index("payment_status_idx").on(table.status),
    check(
      "valid_payment_amount",
      sql`(
        ${table.purpose} = 'EXAM_FEE'
        AND ${table.amountPaise} = 50000
      ) OR (
        ${table.purpose} = 'OBJECTION_FEE'
        AND ${table.amountPaise} = 10000
      )`,
    ),
    check("payment_currency_inr", sql`${table.currency} = 'INR'`),
  ],
);

export const paymentCallbacks = pgTable(
  "payment_callbacks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    gatewayEventId: text("gateway_event_id").notNull(),
    paymentId: uuid("payment_id")
      .references(() => payments.id)
      .notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("gateway_event_unique").on(table.gatewayEventId),
    index("callback_payment_idx").on(table.paymentId),
  ],
);

export const objections = pgTable(
  "objections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .references(() => applications.id)
      .notNull(),
    shiftId: uuid("shift_id").notNull(),
    questionNumber: integer("question_number").notNull(),
    reason: text("reason").notNull(),
    paymentId: uuid("payment_id").references(() => payments.id),
    status: objectionStatus("status").default("DRAFT").notNull(),
    decisionReason: text("decision_reason"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("application_question_objection_unique").on(
      table.applicationId,
      table.shiftId,
      table.questionNumber,
    ),
    uniqueIndex("objection_payment_unique").on(table.paymentId),
    check("valid_question_number", sql`${table.questionNumber} BETWEEN 1 AND 150`),
  ],
);

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    objectionId: uuid("objection_id")
      .references(() => objections.id)
      .notNull(),
    paymentId: uuid("payment_id")
      .references(() => payments.id)
      .notNull(),
    amountPaise: integer("amount_paise").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    gatewayReference: text("gateway_reference"),
    status: refundStatus("status").default("PENDING").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    refundedAt: timestamp("refunded_at", {
      withTimezone: true,
    }),
  },
  (table) => [
    uniqueIndex("one_refund_per_objection").on(table.objectionId),
    uniqueIndex("one_refund_per_payment").on(table.paymentId),
    uniqueIndex("refund_idempotency_unique").on(table.idempotencyKey),
    uniqueIndex("refund_gateway_reference_unique").on(table.gatewayReference),
    check("valid_refund_amount", sql`${table.amountPaise} = 10000`),
  ],
);

export * from "./reliability-schema.js";
