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
  numeric,
  unique,
  uniqueIndex,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";

export const uploadStatus = pgEnum("upload_status", ["UPLOADING", "COMPLETED", "FAILED"]);

export const sheetStatus = pgEnum("sheet_status", [
  "UPLOADED",
  "VALIDATING",
  "REVIEW_REQUIRED",
  "QUARANTINED",
  "VERIFIED",
  "SCORED",
]);

export const keyStatus = pgEnum("key_status", ["DRAFT", "PROVISIONAL", "FINAL", "SUPERSEDED"]);

export const runStatus = pgEnum("run_status", ["PENDING", "RUNNING", "COMPLETED", "FAILED"]);

export const scoringJobStatus = pgEnum("scoring_job_status", [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
]);

export const attendanceStatus = pgEnum("attendance_status", ["PRESENT", "ABSENT"]);

export const uploadSessions = pgTable(
  "upload_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    hubId: text("hub_id").notNull(),
    batchKey: text("batch_key").notNull(),
    expectedParts: integer("expected_parts").notNull(),
    expectedSheets: integer("expected_sheets").notNull(),
    manifestHash: text("manifest_hash").notNull(),
    status: uploadStatus("status").default("UPLOADING").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    uniqueIndex("upload_batch_unique").on(t.examId, t.hubId, t.batchKey),
    unique("upload_exam_reference").on(t.id, t.examId),
    check("valid_expected_parts", sql`${t.expectedParts} > 0`),
    check("valid_expected_sheets", sql`${t.expectedSheets} > 0`),
  ],
);

export const uploadParts = pgTable(
  "upload_parts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .references(() => uploadSessions.id)
      .notNull(),
    partNumber: integer("part_number").notNull(),
    checksum: text("checksum").notNull(),
    objectKey: text("object_key").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    receivedAt: timestamp("received_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("upload_part_unique").on(t.sessionId, t.partNumber),
    check("positive_part_number", sql`${t.partNumber} > 0`),
    check("positive_part_size", sql`${t.sizeBytes} > 0`),
  ],
);

export const answerSheets = pgTable(
  "answer_sheets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    candidateId: uuid("candidate_id").notNull(),
    shiftId: uuid("shift_id").notNull(),
    sessionId: uuid("session_id").notNull(),
    imageHash: text("image_hash").notNull(),
    objectKey: text("object_key").notNull(),
    extractedAnswers: jsonb("extracted_answers"),
    status: sheetStatus("status").default("UPLOADED").notNull(),
    reviewReason: text("review_reason"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    verifiedAt: timestamp("verified_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    foreignKey({
      columns: [t.sessionId, t.examId],
      foreignColumns: [uploadSessions.id, uploadSessions.examId],
    }),
    uniqueIndex("one_sheet_per_candidate_exam").on(t.examId, t.candidateId),
    uniqueIndex("sheet_image_unique").on(t.examId, t.imageHash),
    unique("sheet_exam_reference").on(t.id, t.examId),
    index("sheet_status_idx").on(t.examId, t.status),
    index("sheet_shift_idx").on(t.examId, t.shiftId),
  ],
);

export const sheetConflicts = pgTable(
  "sheet_conflicts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sheetId: uuid("sheet_id")
      .references(() => answerSheets.id)
      .notNull(),
    incomingImageHash: text("incoming_image_hash").notNull(),
    incomingObjectKey: text("incoming_object_key").notNull(),
    reason: text("reason").notNull(),
    resolved: boolean("resolved").default(false).notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [uniqueIndex("sheet_conflict_unique").on(t.sheetId, t.incomingImageHash)],
);

export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    candidateId: uuid("candidate_id").notNull(),
    shiftId: uuid("shift_id").notNull(),
    status: attendanceStatus("status").notNull(),
    sourceVersion: integer("source_version").notNull(),
    recordedAt: timestamp("recorded_at", {
      withTimezone: true,
    }).notNull(),
  },
  (t) => [
    uniqueIndex("attendance_candidate_exam_unique").on(t.examId, t.candidateId),
    check("attendance_version_positive", sql`${t.sourceVersion} > 0`),
  ],
);

export const answerKeyVersions = pgTable(
  "answer_key_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    version: integer("version").notNull(),
    status: keyStatus("status").default("DRAFT").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    publishedAt: timestamp("published_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    uniqueIndex("exam_key_version_unique").on(t.examId, t.version),
    unique("key_exam_reference").on(t.id, t.examId),
    uniqueIndex("one_final_key_per_exam")
      .on(t.examId)
      .where(sql`${t.status} = 'FINAL'`),
    check("positive_key_version", sql`${t.version} > 0`),
  ],
);

export const answerKeyQuestions = pgTable(
  "answer_key_questions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    keyVersionId: uuid("key_version_id")
      .references(() => answerKeyVersions.id)
      .notNull(),
    shiftId: uuid("shift_id").notNull(),
    questionNumber: integer("question_number").notNull(),
    acceptedAnswers: text("accepted_answers").array().notNull(),
    dropped: boolean("dropped").default(false).notNull(),
  },
  (t) => [
    uniqueIndex("key_question_unique").on(t.keyVersionId, t.shiftId, t.questionNumber),
    check("valid_key_question_number", sql`${t.questionNumber} BETWEEN 1 AND 150`),
    check(
      "valid_accepted_answers",
      sql`${t.dropped} OR (
        cardinality(${t.acceptedAnswers}) > 0
        AND array_position(${t.acceptedAnswers}, NULL) IS NULL
        AND ${t.acceptedAnswers} <@ ARRAY['A','B','C','D']::text[]
      )`,
    ),
  ],
);

export const scoringRuns = pgTable(
  "scoring_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    keyVersionId: uuid("key_version_id").notNull(),
    expectedCount: integer("expected_count").notNull(),
    completedCount: integer("completed_count").default(0).notNull(),
    status: runStatus("status").default("PENDING").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    foreignKey({
      columns: [t.keyVersionId, t.examId],
      foreignColumns: [answerKeyVersions.id, answerKeyVersions.examId],
    }),
    uniqueIndex("one_run_per_key").on(t.examId, t.keyVersionId),
    unique("run_exam_reference").on(t.id, t.examId),
    check(
      "valid_scoring_counts",
      sql`${t.expectedCount} >= 0
      AND ${t.completedCount} >= 0
      AND ${t.completedCount} <= ${t.expectedCount}`,
    ),
  ],
);

export const scoringJobs = pgTable(
  "scoring_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    runId: uuid("run_id").notNull(),
    sheetId: uuid("sheet_id").notNull(),
    status: scoringJobStatus("status").default("PENDING").notNull(),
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
    lastError: text("last_error"),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    foreignKey({
      columns: [t.runId, t.examId],
      foreignColumns: [scoringRuns.id, scoringRuns.examId],
    }),
    foreignKey({
      columns: [t.sheetId, t.examId],
      foreignColumns: [answerSheets.id, answerSheets.examId],
    }),
    uniqueIndex("scoring_job_unique").on(t.runId, t.sheetId),
    index("scoring_job_pending_idx").on(t.status, t.nextAttemptAt),
    index("scoring_job_lease_idx").on(t.status, t.leaseExpiresAt),
    check("valid_scoring_attempts", sql`${t.attempts} >= 0`),
  ],
);

export const scores = pgTable(
  "scores",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    sheetId: uuid("sheet_id").notNull(),
    keyVersionId: uuid("key_version_id").notNull(),
    correctCount: integer("correct_count").notNull(),
    wrongCount: integer("wrong_count").notNull(),
    blankCount: integer("blank_count").notNull(),
    droppedCount: integer("dropped_count").default(0).notNull(),
    rawMarks: numeric("raw_marks", {
      precision: 8,
      scale: 2,
    }).notNull(),
    breakdown: jsonb("breakdown").notNull(),
    scoredAt: timestamp("scored_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.sheetId, t.examId],
      foreignColumns: [answerSheets.id, answerSheets.examId],
    }),
    foreignKey({
      columns: [t.keyVersionId, t.examId],
      foreignColumns: [answerKeyVersions.id, answerKeyVersions.examId],
    }),
    uniqueIndex("one_score_per_sheet_key").on(t.sheetId, t.keyVersionId),
    check(
      "valid_answer_counts",
      sql`${t.correctCount} >= 0
      AND ${t.wrongCount} >= 0
      AND ${t.blankCount} >= 0
      AND ${t.droppedCount} >= 0
      AND (${t.correctCount} + ${t.wrongCount}
      + ${t.blankCount} + ${t.droppedCount}) = 150`,
    ),
    check(
      "valid_raw_marks",
      sql`${t.rawMarks} = ${t.correctCount}
      + ${t.droppedCount}
      - (${t.wrongCount} * 0.25)`,
    ),
  ],
);

export const normalisationVersions = pgTable(
  "normalisation_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scoringRunId: uuid("scoring_run_id")
      .references(() => scoringRuns.id)
      .notNull(),
    version: integer("version").notNull(),
    algorithmVersion: text("algorithm_version").notNull(),
    statistics: jsonb("statistics").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("normalisation_version_unique").on(t.scoringRunId, t.version),
    check("positive_normalisation_version", sql`${t.version} > 0`),
  ],
);

export const normalisedScores = pgTable(
  "normalised_scores",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scoreId: uuid("score_id")
      .references(() => scores.id)
      .notNull(),
    normalisationVersionId: uuid("normalisation_version_id")
      .references(() => normalisationVersions.id)
      .notNull(),
    marks: numeric("marks", {
      precision: 12,
      scale: 2,
    }).notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("normalised_score_unique").on(t.scoreId, t.normalisationVersionId),
    index("normalised_marks_idx").on(t.normalisationVersionId, t.marks),
  ],
);

export * from "./reliability-schema.js";
