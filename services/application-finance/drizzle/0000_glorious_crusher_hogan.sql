
CREATE TYPE "public"."application_status" AS ENUM('DRAFT', 'SUBMITTED', 'FEE_PENDING', 'FEE_CONFIRMED', 'WAIVED', 'ELIGIBLE', 'WITHDRAWN');--> statement-breakpoint
CREATE TYPE "public"."objection_status" AS ENUM('DRAFT', 'PAYMENT_PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'UPHELD', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."payment_purpose" AS ENUM('EXAM_FEE', 'OBJECTION_FEE');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('INITIATED', 'PENDING', 'UNCERTAIN', 'CONFIRMED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('PENDING', 'PROCESSING', 'UNCERTAIN', 'REFUNDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"candidate_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"district_preferences" text[] NOT NULL,
	"requires_accessible_seat" boolean DEFAULT false NOT NULL,
	"requires_scribe" boolean DEFAULT false NOT NULL,
	"fee_waiver_approved" boolean DEFAULT false NOT NULL,
	"status" "application_status" DEFAULT 'DRAFT' NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "three_district_preferences" CHECK (cardinality("applications"."district_preferences") = 3
          AND "applications"."district_preferences"[1] IS NOT NULL
          AND "applications"."district_preferences"[2] IS NOT NULL
          AND "applications"."district_preferences"[3] IS NOT NULL
          AND "applications"."district_preferences"[1] <> "applications"."district_preferences"[2]
          AND "applications"."district_preferences"[1] <> "applications"."district_preferences"[3]
          AND "applications"."district_preferences"[2] <> "applications"."district_preferences"[3])
);
--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"name" varchar(200) NOT NULL,
	"password_hash" text NOT NULL,
	"date_of_birth" date NOT NULL,
	"phone" varchar(20),
	"photo_object_key" text,
	"photo_version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "objections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"question_number" integer NOT NULL,
	"reason" text NOT NULL,
	"payment_id" uuid,
	"status" "objection_status" DEFAULT 'DRAFT' NOT NULL,
	"decision_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "valid_question_number" CHECK ("objections"."question_number" BETWEEN 1 AND 150)
);
--> statement-breakpoint
CREATE TABLE "payment_callbacks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gateway_event_id" text NOT NULL,
	"payment_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"purpose" "payment_purpose" NOT NULL,
	"amount_paise" integer NOT NULL,
	"currency" varchar(3) DEFAULT 'INR' NOT NULL,
	"idempotency_key" text NOT NULL,
	"gateway_reference" text,
	"status" "payment_status" DEFAULT 'INITIATED' NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "valid_payment_amount" CHECK ((
        "payments"."purpose" = 'EXAM_FEE'
        AND "payments"."amount_paise" = 50000
      ) OR (
        "payments"."purpose" = 'OBJECTION_FEE'
        AND "payments"."amount_paise" = 10000
      )),
	CONSTRAINT "payment_currency_inr" CHECK ("payments"."currency" = 'INR')
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"objection_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"amount_paise" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"gateway_reference" text,
	"status" "refund_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"refunded_at" timestamp with time zone,
	CONSTRAINT "valid_refund_amount" CHECK ("refunds"."amount_paise" = 10000)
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
ALTER TABLE "applications" ADD CONSTRAINT "applications_candidate_id_candidates_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."candidates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objections" ADD CONSTRAINT "objections_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_callbacks" ADD CONSTRAINT "payment_callbacks_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_objection_id_objections_id_fk" FOREIGN KEY ("objection_id") REFERENCES "public"."objections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_exam_unique" ON "applications" USING btree ("candidate_id","exam_id");--> statement-breakpoint
CREATE INDEX "application_status_idx" ON "applications" USING btree ("exam_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "candidate_email_unique" ON "candidates" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "application_question_objection_unique" ON "objections" USING btree ("application_id","shift_id","question_number");--> statement-breakpoint
CREATE UNIQUE INDEX "objection_payment_unique" ON "objections" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gateway_event_unique" ON "payment_callbacks" USING btree ("gateway_event_id");--> statement-breakpoint
CREATE INDEX "callback_payment_idx" ON "payment_callbacks" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_idempotency_unique" ON "payments" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "gateway_reference_unique" ON "payments" USING btree ("gateway_reference");--> statement-breakpoint
CREATE UNIQUE INDEX "one_exam_fee_per_application" ON "payments" USING btree ("application_id") WHERE "payments"."purpose" = 'EXAM_FEE';--> statement-breakpoint
CREATE INDEX "payment_status_idx" ON "payments" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "one_refund_per_objection" ON "refunds" USING btree ("objection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_refund_per_payment" ON "refunds" USING btree ("payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "refund_idempotency_unique" ON "refunds" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "refund_gateway_reference_unique" ON "refunds" USING btree ("gateway_reference");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox_events" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "outbox_lease_idx" ON "outbox_events" USING btree ("status","lease_expires_at");