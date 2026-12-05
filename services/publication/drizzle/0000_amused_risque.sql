CREATE TYPE "public"."department_event_status" AS ENUM('PENDING', 'DISPATCHED', 'ACKNOWLEDGED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."revision_status" AS ENUM('DRAFT', 'VALIDATING', 'READY', 'SCHEDULED', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."selection_status" AS ENUM('SELECTED', 'SUPERSEDED', 'WITHDRAWN');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');--> statement-breakpoint
CREATE TABLE "candidate_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"revision_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"sheet_image_hash" text NOT NULL,
	"score_id" uuid NOT NULL,
	"normalised_score_id" uuid NOT NULL,
	"raw_marks" numeric(8, 2) NOT NULL,
	"normalised_marks" numeric(12, 2) NOT NULL,
	"wrong_count" integer NOT NULL,
	"date_of_birth" date NOT NULL,
	"score_explanation" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revision_candidate_reference" UNIQUE("revision_id","candidate_id"),
	CONSTRAINT "valid_result_wrong_count" CHECK ("candidate_results"."wrong_count" BETWEEN 0 AND 150),
	CONSTRAINT "valid_result_raw_marks" CHECK ("candidate_results"."raw_marks" BETWEEN -37.50 AND 150)
);
--> statement-breakpoint
CREATE TABLE "department_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"revision_id" uuid NOT NULL,
	"department_id" text NOT NULL,
	"event_type" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "department_event_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acknowledged_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "merit_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"revision_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positive_merit_rank" CHECK ("merit_lists"."rank" > 0)
);
--> statement-breakpoint
CREATE TABLE "publication_heads" (
	"exam_id" uuid PRIMARY KEY NOT NULL,
	"active_revision_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "result_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"revision_number" integer NOT NULL,
	"key_version_id" uuid NOT NULL,
	"scoring_run_id" uuid NOT NULL,
	"normalisation_version_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" "revision_status" DEFAULT 'DRAFT' NOT NULL,
	"expected_count" integer NOT NULL,
	"prepared_count" integer DEFAULT 0 NOT NULL,
	"content_hash" text,
	"publish_at" timestamp with time zone NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revision_exam_reference" UNIQUE("id","exam_id"),
	CONSTRAINT "positive_revision_number" CHECK ("result_revisions"."revision_number" > 0),
	CONSTRAINT "valid_revision_counts" CHECK ("result_revisions"."expected_count" >= 0
        AND "result_revisions"."prepared_count" >= 0
        AND "result_revisions"."prepared_count" <= "result_revisions"."expected_count"),
	CONSTRAINT "published_revision_complete" CHECK ("result_revisions"."status" <> 'PUBLISHED' OR (
        "result_revisions"."prepared_count" = "result_revisions"."expected_count"
        AND "result_revisions"."content_hash" IS NOT NULL
        AND "result_revisions"."published_at" IS NOT NULL
        AND "result_revisions"."published_at" >= "result_revisions"."publish_at"
      ))
);
--> statement-breakpoint
CREATE TABLE "selections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"revision_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"department_id" text NOT NULL,
	"post_id" text NOT NULL,
	"selection_token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"status" "selection_status" DEFAULT 'SELECTED' NOT NULL,
	"selected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revocation_reason" text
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
ALTER TABLE "candidate_results" ADD CONSTRAINT "candidate_results_revision_id_result_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."result_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "department_events" ADD CONSTRAINT "department_events_revision_id_result_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."result_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merit_lists" ADD CONSTRAINT "merit_lists_revision_id_candidate_id_candidate_results_revision_id_candidate_id_fk" FOREIGN KEY ("revision_id","candidate_id") REFERENCES "public"."candidate_results"("revision_id","candidate_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publication_heads" ADD CONSTRAINT "publication_heads_active_revision_id_exam_id_result_revisions_id_exam_id_fk" FOREIGN KEY ("active_revision_id","exam_id") REFERENCES "public"."result_revisions"("id","exam_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selections" ADD CONSTRAINT "selections_revision_id_candidate_id_candidate_results_revision_id_candidate_id_fk" FOREIGN KEY ("revision_id","candidate_id") REFERENCES "public"."candidate_results"("revision_id","candidate_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "revision_score_unique" ON "candidate_results" USING btree ("revision_id","score_id");--> statement-breakpoint
CREATE INDEX "merit_order_idx" ON "candidate_results" USING btree ("revision_id","normalised_marks" DESC NULLS LAST,"wrong_count","date_of_birth","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "department_event_idempotency_unique" ON "department_events" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "department_event_status_idx" ON "department_events" USING btree ("department_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "merit_candidate_unique" ON "merit_lists" USING btree ("revision_id","candidate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "merit_rank_unique" ON "merit_lists" USING btree ("revision_id","rank");--> statement-breakpoint
CREATE UNIQUE INDEX "exam_revision_unique" ON "result_revisions" USING btree ("exam_id","revision_number");--> statement-breakpoint
CREATE UNIQUE INDEX "one_published_revision_per_exam" ON "result_revisions" USING btree ("exam_id") WHERE "result_revisions"."status" = 'PUBLISHED';--> statement-breakpoint
CREATE INDEX "revision_publication_idx" ON "result_revisions" USING btree ("status","publish_at");--> statement-breakpoint
CREATE UNIQUE INDEX "selection_token_unique" ON "selections" USING btree ("selection_token");--> statement-breakpoint
CREATE UNIQUE INDEX "one_selection_per_revision" ON "selections" USING btree ("revision_id","candidate_id") WHERE "selections"."status" = 'SELECTED';--> statement-breakpoint
CREATE INDEX "department_selection_idx" ON "selections" USING btree ("department_id","revision_id","status");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox_events" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "outbox_lease_idx" ON "outbox_events" USING btree ("status","lease_expires_at");