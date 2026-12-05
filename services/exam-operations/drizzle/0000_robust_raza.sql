CREATE TYPE "public"."admit_card_status" AS ENUM('QUEUED', 'GENERATING', 'READY', 'FAILED', 'SUPERSEDED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."allocation_run_status" AS ENUM('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."allocation_status" AS ENUM('ACTIVE', 'REVOKED', 'SUPERSEDED');--> statement-breakpoint
CREATE TYPE "public"."attendance_status" AS ENUM('PRESENT', 'ABSENT');--> statement-breakpoint
CREATE TYPE "public"."centre_status" AS ENUM('ACTIVE', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."job_priority" AS ENUM('BULK', 'URGENT');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');--> statement-breakpoint
CREATE TABLE "admit_card_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"priority" "job_priority" DEFAULT 'BULK' NOT NULL,
	"status" "job_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "admit_job_attempts_valid" CHECK ("admit_card_jobs"."attempts" >= 0)
);--> statement-breakpoint
CREATE TABLE "admit_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"allocation_id" uuid NOT NULL,
	"photo_version_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"qr_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"object_key" text,
	"status" "admit_card_status" DEFAULT 'QUEUED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"generated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "positive_card_version" CHECK ("admit_cards"."version" > 0),
	CONSTRAINT "ready_card_has_file" CHECK ("admit_cards"."status" <> 'READY' OR "admit_cards"."object_key" IS NOT NULL)
);--> statement-breakpoint
CREATE TABLE "allocation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"input_hash" text NOT NULL,
	"seed" integer DEFAULT 42 NOT NULL,
	"algorithm_version" text NOT NULL,
	"status" "allocation_run_status" DEFAULT 'PENDING' NOT NULL,
	"expected_candidates" integer NOT NULL,
	"allocated_candidates" integer DEFAULT 0 NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "valid_allocation_counts" CHECK ("allocation_runs"."expected_candidates" >= 0
      AND "allocation_runs"."allocated_candidates" >= 0
      AND "allocation_runs"."allocated_candidates" <= "allocation_runs"."expected_candidates")
);--> statement-breakpoint
CREATE TABLE "allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"status" "allocation_status" DEFAULT 'ACTIVE' NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"allocation_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"source_version" integer NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_version_positive" CHECK ("attendance"."source_version" > 0)
);--> statement-breakpoint
CREATE TABLE "centres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"district_id" text NOT NULL,
	"name" text NOT NULL,
	"address" text NOT NULL,
	"status" "centre_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "eligible_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"candidate_name" text NOT NULL,
	"district_preferences" text[] NOT NULL,
	"application_time" timestamp with time zone NOT NULL,
	"requires_accessible_seat" boolean DEFAULT false NOT NULL,
	"requires_scribe" boolean DEFAULT false NOT NULL,
	"source_version" integer DEFAULT 1 NOT NULL,
	"eligible" boolean DEFAULT true NOT NULL,
	CONSTRAINT "eligible_three_preferences" CHECK (cardinality("eligible_candidates"."district_preferences") = 3
      AND "eligible_candidates"."district_preferences"[1] IS NOT NULL
      AND "eligible_candidates"."district_preferences"[2] IS NOT NULL
      AND "eligible_candidates"."district_preferences"[3] IS NOT NULL
      AND "eligible_candidates"."district_preferences"[1] <> "eligible_candidates"."district_preferences"[2]
      AND "eligible_candidates"."district_preferences"[1] <> "eligible_candidates"."district_preferences"[3]
      AND "eligible_candidates"."district_preferences"[2] <> "eligible_candidates"."district_preferences"[3])
);--> statement-breakpoint
CREATE TABLE "photo_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"object_key" text NOT NULL,
	"checksum" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positive_photo_version" CHECK ("photo_versions"."version" > 0)
);--> statement-breakpoint
CREATE TABLE "seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"centre_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"seat_number" integer NOT NULL,
	"accessible" boolean DEFAULT false NOT NULL,
	"scribe_supported" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	CONSTRAINT "positive_seat_number" CHECK ("seats"."seat_number" > 0)
);--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"shift_number" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	CONSTRAINT "valid_shift_number" CHECK ("shifts"."shift_number" BETWEEN 1 AND 3),
	CONSTRAINT "valid_shift_time" CHECK ("shifts"."ends_at" > "shifts"."starts_at")
);--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_type" text NOT NULL,
	"schema_version" integer NOT NULL,
	"envelope" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"last_error" text,
	CONSTRAINT "outbox_attempts_nonnegative" CHECK ("outbox_events"."attempts" >= 0)
);--> statement-breakpoint
CREATE TABLE "processed_events" (
	"event_id" uuid NOT NULL,
	"consumer_name" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "processed_events_consumer_name_event_id_pk" PRIMARY KEY("consumer_name","event_id")
);--> statement-breakpoint
CREATE UNIQUE INDEX "one_job_per_admit_card" ON "admit_card_jobs" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "admit_job_pending_idx" ON "admit_card_jobs" USING btree ("status","priority","next_attempt_at");--> statement-breakpoint
CREATE INDEX "admit_job_lease_idx" ON "admit_card_jobs" USING btree ("status","lease_expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "admit_card_version_unique" ON "admit_cards" USING btree ("exam_id","candidate_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "admit_card_qr_unique" ON "admit_cards" USING btree ("qr_token");--> statement-breakpoint
CREATE UNIQUE INDEX "one_current_admit_card" ON "admit_cards" USING btree ("exam_id","candidate_id") WHERE "admit_cards"."status" IN ('QUEUED', 'GENERATING', 'READY', 'FAILED');--> statement-breakpoint
CREATE INDEX "admit_card_status_idx" ON "admit_cards" USING btree ("exam_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "allocation_run_input_unique" ON "allocation_runs" USING btree ("exam_id","input_hash","algorithm_version","seed");--> statement-breakpoint
CREATE UNIQUE INDEX "allocation_run_exam_reference" ON "allocation_runs" USING btree ("id","exam_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_running_allocation_per_exam" ON "allocation_runs" USING btree ("exam_id") WHERE "allocation_runs"."status" = 'RUNNING';--> statement-breakpoint
CREATE UNIQUE INDEX "one_active_seat" ON "allocations" USING btree ("seat_id") WHERE "allocations"."status" = 'ACTIVE';--> statement-breakpoint
CREATE UNIQUE INDEX "one_candidate_seat" ON "allocations" USING btree ("exam_id","candidate_id") WHERE "allocations"."status" = 'ACTIVE';--> statement-breakpoint
CREATE UNIQUE INDEX "allocation_candidate_reference" ON "allocations" USING btree ("id","exam_id","candidate_id");--> statement-breakpoint
CREATE INDEX "allocation_run_idx" ON "allocations" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "allocation_attendance_unique" ON "attendance" USING btree ("allocation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "centre_code_unique" ON "centres" USING btree ("code");--> statement-breakpoint
CREATE INDEX "centre_district_idx" ON "centres" USING btree ("district_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "eligible_candidate_exam_unique" ON "eligible_candidates" USING btree ("exam_id","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eligible_application_unique" ON "eligible_candidates" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "candidate_allocation_order" ON "eligible_candidates" USING btree ("exam_id","application_time","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_photo_version_unique" ON "photo_versions" USING btree ("candidate_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "photo_candidate_reference" ON "photo_versions" USING btree ("id","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "physical_seat_unique" ON "seats" USING btree ("centre_id","shift_id","seat_number");--> statement-breakpoint
CREATE UNIQUE INDEX "seat_exam_reference" ON "seats" USING btree ("id","exam_id");--> statement-breakpoint
CREATE INDEX "seat_allocation_idx" ON "seats" USING btree ("exam_id","centre_id","shift_id","enabled");--> statement-breakpoint
CREATE UNIQUE INDEX "exam_shift_unique" ON "shifts" USING btree ("exam_id","shift_number");--> statement-breakpoint
CREATE UNIQUE INDEX "shift_exam_reference" ON "shifts" USING btree ("id","exam_id");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox_events" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "outbox_lease_idx" ON "outbox_events" USING btree ("status","lease_expires_at");--> statement-breakpoint
ALTER TABLE "admit_card_jobs" ADD CONSTRAINT "admit_card_jobs_card_id_admit_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."admit_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admit_cards" ADD CONSTRAINT "admit_cards_allocation_id_exam_id_candidate_id_allocations_id_exam_id_candidate_id_fk" FOREIGN KEY ("allocation_id","exam_id","candidate_id") REFERENCES "public"."allocations"("id","exam_id","candidate_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admit_cards" ADD CONSTRAINT "admit_cards_photo_version_id_candidate_id_photo_versions_id_candidate_id_fk" FOREIGN KEY ("photo_version_id","candidate_id") REFERENCES "public"."photo_versions"("id","candidate_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_exam_id_candidate_id_eligible_candidates_exam_id_candidate_id_fk" FOREIGN KEY ("exam_id","candidate_id") REFERENCES "public"."eligible_candidates"("exam_id","candidate_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_seat_id_exam_id_seats_id_exam_id_fk" FOREIGN KEY ("seat_id","exam_id") REFERENCES "public"."seats"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_run_id_exam_id_allocation_runs_id_exam_id_fk" FOREIGN KEY ("run_id","exam_id") REFERENCES "public"."allocation_runs"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_allocation_id_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."allocations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_centre_id_centres_id_fk" FOREIGN KEY ("centre_id") REFERENCES "public"."centres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_shift_id_exam_id_shifts_id_exam_id_fk" FOREIGN KEY ("shift_id","exam_id") REFERENCES "public"."shifts"("id","exam_id") ON DELETE no action ON UPDATE no action;
