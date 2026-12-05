import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";

export const centreStatus = pgEnum("centre_status", ["ACTIVE", "CANCELLED"]);

export const allocationRunStatus = pgEnum("allocation_run_status", [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
]);

export const allocationStatus = pgEnum("allocation_status", ["ACTIVE", "REVOKED", "SUPERSEDED"]);

export const admitCardStatus = pgEnum("admit_card_status", [
  "QUEUED",
  "GENERATING",
  "READY",
  "FAILED",
  "SUPERSEDED",
  "REVOKED",
]);

export const jobStatus = pgEnum("job_status", ["PENDING", "PROCESSING", "COMPLETED", "FAILED"]);

export const jobPriority = pgEnum("job_priority", ["BULK", "URGENT"]);

export const attendanceStatus = pgEnum("attendance_status", ["PRESENT", "ABSENT"]);

export const centres = pgTable(
  "centres",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull(),
    districtId: text("district_id").notNull(),
    name: text("name").notNull(),
    address: text("address").notNull(),
    status: centreStatus("status").default("ACTIVE").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("centre_code_unique").on(t.code),
    index("centre_district_idx").on(t.districtId, t.status),
  ],
);

export const shifts = pgTable(
  "shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    shiftNumber: integer("shift_number").notNull(),
    startsAt: timestamp("starts_at", {
      withTimezone: true,
    }).notNull(),
    endsAt: timestamp("ends_at", {
      withTimezone: true,
    }).notNull(),
  },
  (t) => [
    uniqueIndex("exam_shift_unique").on(t.examId, t.shiftNumber),
    uniqueIndex("shift_exam_reference").on(t.id, t.examId),
    check("valid_shift_number", sql`${t.shiftNumber} BETWEEN 1 AND 3`),
    check("valid_shift_time", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const seats = pgTable(
  "seats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    centreId: uuid("centre_id")
      .references(() => centres.id)
      .notNull(),
    shiftId: uuid("shift_id")
      .references(() => shifts.id)
      .notNull(),
    examId: uuid("exam_id").notNull(),
    seatNumber: integer("seat_number").notNull(),
    accessible: boolean("accessible").default(false).notNull(),
    scribeSupported: boolean("scribe_supported").default(false).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
  },
  (t) => [
    uniqueIndex("physical_seat_unique").on(t.centreId, t.shiftId, t.seatNumber),
    uniqueIndex("seat_exam_reference").on(t.id, t.examId),
    foreignKey({
      columns: [t.shiftId, t.examId],
      foreignColumns: [shifts.id, shifts.examId],
    }),
    index("seat_allocation_idx").on(t.examId, t.centreId, t.shiftId, t.enabled),
    check("positive_seat_number", sql`${t.seatNumber} > 0`),
  ],
);

export const eligibleCandidates = pgTable(
  "eligible_candidates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    candidateId: uuid("candidate_id").notNull(),
    applicationId: uuid("application_id").notNull(),
    examId: uuid("exam_id").notNull(),
    candidateName: text("candidate_name").notNull(),
    districtPreferences: text("district_preferences").array().notNull(),
    applicationTime: timestamp("application_time", {
      withTimezone: true,
    }).notNull(),
    requiresAccessibleSeat: boolean("requires_accessible_seat").default(false).notNull(),
    requiresScribe: boolean("requires_scribe").default(false).notNull(),
    sourceVersion: integer("source_version").default(1).notNull(),
    eligible: boolean("eligible").default(true).notNull(),
  },
  (t) => [
    uniqueIndex("eligible_candidate_exam_unique").on(t.examId, t.candidateId),
    uniqueIndex("eligible_application_unique").on(t.applicationId),
    index("candidate_allocation_order").on(t.examId, t.applicationTime, t.candidateId),
    check(
      "eligible_three_preferences",
      sql`cardinality(${t.districtPreferences}) = 3
      AND ${t.districtPreferences}[1] IS NOT NULL
      AND ${t.districtPreferences}[2] IS NOT NULL
      AND ${t.districtPreferences}[3] IS NOT NULL
      AND ${t.districtPreferences}[1] <> ${t.districtPreferences}[2]
      AND ${t.districtPreferences}[1] <> ${t.districtPreferences}[3]
      AND ${t.districtPreferences}[2] <> ${t.districtPreferences}[3]`,
    ),
  ],
);

export const allocationRuns = pgTable(
  "allocation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    examId: uuid("exam_id").notNull(),
    inputHash: text("input_hash").notNull(),
    seed: integer("seed").default(42).notNull(),
    algorithmVersion: text("algorithm_version").notNull(),
    status: allocationRunStatus("status").default("PENDING").notNull(),
    expectedCandidates: integer("expected_candidates").notNull(),
    allocatedCandidates: integer("allocated_candidates").default(0).notNull(),
    failureReason: text("failure_reason"),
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
    uniqueIndex("allocation_run_input_unique").on(
      t.examId,
      t.inputHash,
      t.algorithmVersion,
      t.seed,
    ),
    uniqueIndex("allocation_run_exam_reference").on(t.id, t.examId),
    uniqueIndex("one_running_allocation_per_exam")
      .on(t.examId)
      .where(sql`${t.status} = 'RUNNING'`),
    check(
      "valid_allocation_counts",
      sql`${t.expectedCandidates} >= 0
      AND ${t.allocatedCandidates} >= 0
      AND ${t.allocatedCandidates} <= ${t.expectedCandidates}`,
    ),
  ],
);

export const allocations = pgTable(
  "allocations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    candidateId: uuid("candidate_id").notNull(),
    examId: uuid("exam_id").notNull(),
    seatId: uuid("seat_id").notNull(),
    runId: uuid("run_id").notNull(),
    status: allocationStatus("status").default("ACTIVE").notNull(),
    assignedAt: timestamp("assigned_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    foreignKey({
      columns: [t.examId, t.candidateId],
      foreignColumns: [eligibleCandidates.examId, eligibleCandidates.candidateId],
    }),
    foreignKey({
      columns: [t.seatId, t.examId],
      foreignColumns: [seats.id, seats.examId],
    }),
    foreignKey({
      columns: [t.runId, t.examId],
      foreignColumns: [allocationRuns.id, allocationRuns.examId],
    }),
    uniqueIndex("one_active_seat")
      .on(t.seatId)
      .where(sql`${t.status} = 'ACTIVE'`),
    uniqueIndex("one_candidate_seat")
      .on(t.examId, t.candidateId)
      .where(sql`${t.status} = 'ACTIVE'`),
    uniqueIndex("allocation_candidate_reference").on(t.id, t.examId, t.candidateId),
    index("allocation_run_idx").on(t.runId),
  ],
);

export const photoVersions = pgTable(
  "photo_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    candidateId: uuid("candidate_id").notNull(),
    version: integer("version").notNull(),
    objectKey: text("object_key").notNull(),
    checksum: text("checksum").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("candidate_photo_version_unique").on(t.candidateId, t.version),
    uniqueIndex("photo_candidate_reference").on(t.id, t.candidateId),
    check("positive_photo_version", sql`${t.version} > 0`),
  ],
);

export const admitCards = pgTable(
  "admit_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    candidateId: uuid("candidate_id").notNull(),
    examId: uuid("exam_id").notNull(),
    allocationId: uuid("allocation_id").notNull(),
    photoVersionId: uuid("photo_version_id").notNull(),
    version: integer("version").notNull(),
    qrToken: uuid("qr_token").defaultRandom().notNull(),
    objectKey: text("object_key"),
    status: admitCardStatus("status").default("QUEUED").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    generatedAt: timestamp("generated_at", {
      withTimezone: true,
    }),
    revokedAt: timestamp("revoked_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    foreignKey({
      columns: [t.allocationId, t.examId, t.candidateId],
      foreignColumns: [allocations.id, allocations.examId, allocations.candidateId],
    }),
    foreignKey({
      columns: [t.photoVersionId, t.candidateId],
      foreignColumns: [photoVersions.id, photoVersions.candidateId],
    }),
    uniqueIndex("admit_card_version_unique").on(t.examId, t.candidateId, t.version),
    uniqueIndex("admit_card_qr_unique").on(t.qrToken),
    uniqueIndex("one_current_admit_card")
      .on(t.examId, t.candidateId)
      .where(sql`${t.status} IN ('QUEUED', 'GENERATING', 'READY', 'FAILED')`),
    check("positive_card_version", sql`${t.version} > 0`),
    check("ready_card_has_file", sql`${t.status} <> 'READY' OR ${t.objectKey} IS NOT NULL`),
    index("admit_card_status_idx").on(t.examId, t.status),
  ],
);

export const admitCardJobs = pgTable(
  "admit_card_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cardId: uuid("card_id")
      .references(() => admitCards.id)
      .notNull(),
    priority: jobPriority("priority").default("BULK").notNull(),
    status: jobStatus("status").default("PENDING").notNull(),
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
    uniqueIndex("one_job_per_admit_card").on(t.cardId),
    index("admit_job_pending_idx").on(t.status, t.priority, t.nextAttemptAt),
    index("admit_job_lease_idx").on(t.status, t.leaseExpiresAt),
    check("admit_job_attempts_valid", sql`${t.attempts} >= 0`),
  ],
);

export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    allocationId: uuid("allocation_id")
      .references(() => allocations.id)
      .notNull(),
    status: attendanceStatus("status").notNull(),
    sourceVersion: integer("source_version").notNull(),
    recordedAt: timestamp("recorded_at", {
      withTimezone: true,
    }).notNull(),
    receivedAt: timestamp("received_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("allocation_attendance_unique").on(t.allocationId),
    check("attendance_version_positive", sql`${t.sourceVersion} > 0`),
  ],
);

export * from "./reliability-schema.js";
