import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  timestamp,
  date,
  numeric,
  jsonb,
  unique,
  uniqueIndex,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";

export const revisionStatus = pgEnum("revision_status", [
  "DRAFT",
  "VALIDATING",
  "READY",
  "SCHEDULED",
  "PUBLISHED",
  "SUPERSEDED",
  "WITHDRAWN",
  "FAILED",
]);

export const selectionStatus = pgEnum("selection_status", ["SELECTED", "SUPERSEDED", "WITHDRAWN"]);

export const departmentEventStatus = pgEnum("department_event_status", [
  "PENDING",
  "DISPATCHED",
  "ACKNOWLEDGED",
  "FAILED",
]);

export const resultRevisions = pgTable(
  "result_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    revisionNumber: integer("revision_number").notNull(),
    keyVersionId: uuid("key_version_id").notNull(),
    scoringRunId: uuid("scoring_run_id").notNull(),
    normalisationVersionId: uuid("normalisation_version_id").notNull(),
    reason: text("reason").notNull(),
    status: revisionStatus("status").default("DRAFT").notNull(),
    expectedCount: integer("expected_count").notNull(),
    preparedCount: integer("prepared_count").default(0).notNull(),
    contentHash: text("content_hash"),
    publishAt: timestamp("publish_at", {
      withTimezone: true,
    }).notNull(),
    publishedAt: timestamp("published_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    unique("revision_exam_reference").on(t.id, t.examId),
    uniqueIndex("exam_revision_unique").on(t.examId, t.revisionNumber),
    uniqueIndex("one_published_revision_per_exam")
      .on(t.examId)
      .where(sql`${t.status} = 'PUBLISHED'`),
    index("revision_publication_idx").on(t.status, t.publishAt),
    check("positive_revision_number", sql`${t.revisionNumber} > 0`),
    check(
      "valid_revision_counts",
      sql`${t.expectedCount} >= 0
        AND ${t.preparedCount} >= 0
        AND ${t.preparedCount} <= ${t.expectedCount}`,
    ),
    check(
      "published_revision_complete",
      sql`${t.status} <> 'PUBLISHED' OR (
        ${t.preparedCount} = ${t.expectedCount}
        AND ${t.contentHash} IS NOT NULL
        AND ${t.publishedAt} IS NOT NULL
        AND ${t.publishedAt} >= ${t.publishAt}
      )`,
    ),
  ],
);

export const candidateResults = pgTable(
  "candidate_results",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    revisionId: uuid("revision_id")
      .references(() => resultRevisions.id)
      .notNull(),
    candidateId: uuid("candidate_id").notNull(),
    shiftId: uuid("shift_id").notNull(),
    sheetId: uuid("sheet_id").notNull(),
    sheetImageHash: text("sheet_image_hash").notNull(),
    scoreId: uuid("score_id").notNull(),
    normalisedScoreId: uuid("normalised_score_id").notNull(),
    rawMarks: numeric("raw_marks", {
      precision: 8,
      scale: 2,
    }).notNull(),
    normalisedMarks: numeric("normalised_marks", {
      precision: 12,
      scale: 2,
    }).notNull(),
    wrongCount: integer("wrong_count").notNull(),
    dateOfBirth: date("date_of_birth").notNull(),
    scoreExplanation: jsonb("score_explanation").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    unique("revision_candidate_reference").on(t.revisionId, t.candidateId),
    uniqueIndex("revision_score_unique").on(t.revisionId, t.scoreId),
    index("merit_order_idx").on(
      t.revisionId,
      t.normalisedMarks.desc(),
      t.wrongCount,
      t.dateOfBirth,
      t.candidateId,
    ),
    check("valid_result_wrong_count", sql`${t.wrongCount} BETWEEN 0 AND 150`),
    check("valid_result_raw_marks", sql`${t.rawMarks} BETWEEN -37.50 AND 150`),
  ],
);

export const meritLists = pgTable(
  "merit_lists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    revisionId: uuid("revision_id").notNull(),
    candidateId: uuid("candidate_id").notNull(),
    rank: integer("rank").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.revisionId, t.candidateId],
      foreignColumns: [candidateResults.revisionId, candidateResults.candidateId],
    }),
    uniqueIndex("merit_candidate_unique").on(t.revisionId, t.candidateId),
    uniqueIndex("merit_rank_unique").on(t.revisionId, t.rank),
    check("positive_merit_rank", sql`${t.rank} > 0`),
  ],
);

export const selections = pgTable(
  "selections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    revisionId: uuid("revision_id").notNull(),
    candidateId: uuid("candidate_id").notNull(),
    departmentId: text("department_id").notNull(),
    postId: text("post_id").notNull(),
    selectionToken: uuid("selection_token").defaultRandom().notNull(),
    status: selectionStatus("status").default("SELECTED").notNull(),
    selectedAt: timestamp("selected_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", {
      withTimezone: true,
    }),
    revocationReason: text("revocation_reason"),
  },
  (t) => [
    foreignKey({
      columns: [t.revisionId, t.candidateId],
      foreignColumns: [candidateResults.revisionId, candidateResults.candidateId],
    }),
    uniqueIndex("selection_token_unique").on(t.selectionToken),
    uniqueIndex("one_selection_per_revision")
      .on(t.revisionId, t.candidateId)
      .where(sql`${t.status} = 'SELECTED'`),
    index("department_selection_idx").on(t.departmentId, t.revisionId, t.status),
  ],
);

export const publicationHeads = pgTable(
  "publication_heads",
  {
    examId: uuid("exam_id").primaryKey(),
    activeRevisionId: uuid("active_revision_id").notNull(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.activeRevisionId, t.examId],
      foreignColumns: [resultRevisions.id, resultRevisions.examId],
    }),
  ],
);

export const departmentEvents = pgTable(
  "department_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    revisionId: uuid("revision_id")
      .references(() => resultRevisions.id)
      .notNull(),
    departmentId: text("department_id").notNull(),
    eventType: text("event_type").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payload: jsonb("payload").notNull(),
    status: departmentEventStatus("status").default("PENDING").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    acknowledgedAt: timestamp("acknowledged_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    uniqueIndex("department_event_idempotency_unique").on(t.idempotencyKey),
    index("department_event_status_idx").on(t.departmentId, t.status),
  ],
);

export * from "./reliability-schema.js";
