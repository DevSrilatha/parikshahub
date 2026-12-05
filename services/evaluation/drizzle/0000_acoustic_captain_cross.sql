CREATE TYPE "public"."attendance_status" AS ENUM('PRESENT', 'ABSENT');--> statement-breakpoint
CREATE TYPE "public"."key_status" AS ENUM('DRAFT', 'PROVISIONAL', 'FINAL', 'SUPERSEDED');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."scoring_job_status" AS ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."sheet_status" AS ENUM('UPLOADED', 'VALIDATING', 'REVIEW_REQUIRED', 'QUARANTINED', 'VERIFIED', 'SCORED');--> statement-breakpoint
CREATE TYPE "public"."upload_status" AS ENUM('UPLOADING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');--> statement-breakpoint
CREATE TABLE "answer_key_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_version_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"question_number" integer NOT NULL,
	"accepted_answers" text[] NOT NULL,
	"dropped" boolean DEFAULT false NOT NULL,
	CONSTRAINT "valid_key_question_number" CHECK ("answer_key_questions"."question_number" BETWEEN 1 AND 150),
	CONSTRAINT "valid_accepted_answers" CHECK ("answer_key_questions"."dropped" OR (
        cardinality("answer_key_questions"."accepted_answers") > 0
        AND array_position("answer_key_questions"."accepted_answers", NULL) IS NULL
        AND "answer_key_questions"."accepted_answers" <@ ARRAY['A','B','C','D']::text[]
      ))
);
--> statement-breakpoint
CREATE TABLE "answer_key_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" "key_status" DEFAULT 'DRAFT' NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "key_exam_reference" UNIQUE("id","exam_id"),
	CONSTRAINT "positive_key_version" CHECK ("answer_key_versions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "answer_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"image_hash" text NOT NULL,
	"object_key" text NOT NULL,
	"extracted_answers" jsonb,
	"status" "sheet_status" DEFAULT 'UPLOADED' NOT NULL,
	"review_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_at" timestamp with time zone,
	CONSTRAINT "sheet_exam_reference" UNIQUE("id","exam_id")
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"source_version" integer NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "attendance_version_positive" CHECK ("attendance"."source_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "normalisation_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scoring_run_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"algorithm_version" text NOT NULL,
	"statistics" jsonb NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positive_normalisation_version" CHECK ("normalisation_versions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "normalised_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"score_id" uuid NOT NULL,
	"normalisation_version_id" uuid NOT NULL,
	"marks" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"key_version_id" uuid NOT NULL,
	"correct_count" integer NOT NULL,
	"wrong_count" integer NOT NULL,
	"blank_count" integer NOT NULL,
	"dropped_count" integer DEFAULT 0 NOT NULL,
	"raw_marks" numeric(8, 2) NOT NULL,
	"breakdown" jsonb NOT NULL,
	"scored_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "valid_answer_counts" CHECK ("scores"."correct_count" >= 0
      AND "scores"."wrong_count" >= 0
      AND "scores"."blank_count" >= 0
      AND "scores"."dropped_count" >= 0
      AND ("scores"."correct_count" + "scores"."wrong_count"
      + "scores"."blank_count" + "scores"."dropped_count") = 150),
	CONSTRAINT "valid_raw_marks" CHECK ("scores"."raw_marks" = "scores"."correct_count"
      + "scores"."dropped_count"
      - ("scores"."wrong_count" * 0.25))
);
--> statement-breakpoint
CREATE TABLE "scoring_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"status" "scoring_job_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"completed_at" timestamp with time zone,
	CONSTRAINT "valid_scoring_attempts" CHECK ("scoring_jobs"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "scoring_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"key_version_id" uuid NOT NULL,
	"expected_count" integer NOT NULL,
	"completed_count" integer DEFAULT 0 NOT NULL,
	"status" "run_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "run_exam_reference" UNIQUE("id","exam_id"),
	CONSTRAINT "valid_scoring_counts" CHECK ("scoring_runs"."expected_count" >= 0
      AND "scoring_runs"."completed_count" >= 0
      AND "scoring_runs"."completed_count" <= "scoring_runs"."expected_count")
);
--> statement-breakpoint
CREATE TABLE "sheet_conflicts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sheet_id" uuid NOT NULL,
	"incoming_image_hash" text NOT NULL,
	"incoming_object_key" text NOT NULL,
	"reason" text NOT NULL,
	"resolved" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "upload_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"part_number" integer NOT NULL,
	"checksum" text NOT NULL,
	"object_key" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positive_part_number" CHECK ("upload_parts"."part_number" > 0),
	CONSTRAINT "positive_part_size" CHECK ("upload_parts"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "upload_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"hub_id" text NOT NULL,
	"batch_key" text NOT NULL,
	"expected_parts" integer NOT NULL,
	"expected_sheets" integer NOT NULL,
	"manifest_hash" text NOT NULL,
	"status" "upload_status" DEFAULT 'UPLOADING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "upload_exam_reference" UNIQUE("id","exam_id"),
	CONSTRAINT "valid_expected_parts" CHECK ("upload_sessions"."expected_parts" > 0),
	CONSTRAINT "valid_expected_sheets" CHECK ("upload_sessions"."expected_sheets" > 0)
);
--> statement-breakpoint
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
);
--> statement-breakpoint
CREATE TABLE "processed_events" (
	"event_id" uuid NOT NULL,
	"consumer_name" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "processed_events_consumer_name_event_id_pk" PRIMARY KEY("consumer_name","event_id")
);
--> statement-breakpoint
ALTER TABLE "answer_key_questions" ADD CONSTRAINT "answer_key_questions_key_version_id_answer_key_versions_id_fk" FOREIGN KEY ("key_version_id") REFERENCES "public"."answer_key_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_sheets" ADD CONSTRAINT "answer_sheets_session_id_exam_id_upload_sessions_id_exam_id_fk" FOREIGN KEY ("session_id","exam_id") REFERENCES "public"."upload_sessions"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "normalisation_versions" ADD CONSTRAINT "normalisation_versions_scoring_run_id_scoring_runs_id_fk" FOREIGN KEY ("scoring_run_id") REFERENCES "public"."scoring_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "normalised_scores" ADD CONSTRAINT "normalised_scores_score_id_scores_id_fk" FOREIGN KEY ("score_id") REFERENCES "public"."scores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "normalised_scores" ADD CONSTRAINT "normalised_scores_normalisation_version_id_normalisation_versions_id_fk" FOREIGN KEY ("normalisation_version_id") REFERENCES "public"."normalisation_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_sheet_id_exam_id_answer_sheets_id_exam_id_fk" FOREIGN KEY ("sheet_id","exam_id") REFERENCES "public"."answer_sheets"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_key_version_id_exam_id_answer_key_versions_id_exam_id_fk" FOREIGN KEY ("key_version_id","exam_id") REFERENCES "public"."answer_key_versions"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scoring_jobs" ADD CONSTRAINT "scoring_jobs_run_id_exam_id_scoring_runs_id_exam_id_fk" FOREIGN KEY ("run_id","exam_id") REFERENCES "public"."scoring_runs"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scoring_jobs" ADD CONSTRAINT "scoring_jobs_sheet_id_exam_id_answer_sheets_id_exam_id_fk" FOREIGN KEY ("sheet_id","exam_id") REFERENCES "public"."answer_sheets"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scoring_runs" ADD CONSTRAINT "scoring_runs_key_version_id_exam_id_answer_key_versions_id_exam_id_fk" FOREIGN KEY ("key_version_id","exam_id") REFERENCES "public"."answer_key_versions"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_conflicts" ADD CONSTRAINT "sheet_conflicts_sheet_id_answer_sheets_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."answer_sheets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_parts" ADD CONSTRAINT "upload_parts_session_id_upload_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."upload_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "key_question_unique" ON "answer_key_questions" USING btree ("key_version_id","shift_id","question_number");--> statement-breakpoint
CREATE UNIQUE INDEX "exam_key_version_unique" ON "answer_key_versions" USING btree ("exam_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "one_final_key_per_exam" ON "answer_key_versions" USING btree ("exam_id") WHERE "answer_key_versions"."status" = 'FINAL';--> statement-breakpoint
CREATE UNIQUE INDEX "one_sheet_per_candidate_exam" ON "answer_sheets" USING btree ("exam_id","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sheet_image_unique" ON "answer_sheets" USING btree ("exam_id","image_hash");--> statement-breakpoint
CREATE INDEX "sheet_status_idx" ON "answer_sheets" USING btree ("exam_id","status");--> statement-breakpoint
CREATE INDEX "sheet_shift_idx" ON "answer_sheets" USING btree ("exam_id","shift_id");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_candidate_exam_unique" ON "attendance" USING btree ("exam_id","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "normalisation_version_unique" ON "normalisation_versions" USING btree ("scoring_run_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "normalised_score_unique" ON "normalised_scores" USING btree ("score_id","normalisation_version_id");--> statement-breakpoint
CREATE INDEX "normalised_marks_idx" ON "normalised_scores" USING btree ("normalisation_version_id","marks");--> statement-breakpoint
CREATE UNIQUE INDEX "one_score_per_sheet_key" ON "scores" USING btree ("sheet_id","key_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scoring_job_unique" ON "scoring_jobs" USING btree ("run_id","sheet_id");--> statement-breakpoint
CREATE INDEX "scoring_job_pending_idx" ON "scoring_jobs" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "scoring_job_lease_idx" ON "scoring_jobs" USING btree ("status","lease_expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_run_per_key" ON "scoring_runs" USING btree ("exam_id","key_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sheet_conflict_unique" ON "sheet_conflicts" USING btree ("sheet_id","incoming_image_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "upload_part_unique" ON "upload_parts" USING btree ("session_id","part_number");--> statement-breakpoint
CREATE UNIQUE INDEX "upload_batch_unique" ON "upload_sessions" USING btree ("exam_id","hub_id","batch_key");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox_events" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "outbox_lease_idx" ON "outbox_events" USING btree ("status","lease_expires_at");