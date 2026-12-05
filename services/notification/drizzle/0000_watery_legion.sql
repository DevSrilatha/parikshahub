CREATE TYPE "public"."delivery_status" AS ENUM('PENDING', 'ACCEPTED', 'DELIVERED', 'FAILED', 'UNCERTAIN');--> statement-breakpoint
CREATE TYPE "public"."notification_channel" AS ENUM('SMS', 'WHATSAPP', 'WEBHOOK');--> statement-breakpoint
CREATE TYPE "public"."notification_status" AS ENUM('PENDING', 'PROCESSING', 'ACCEPTED', 'DELIVERED', 'UNCERTAIN', 'FAILED', 'DEAD_LETTERED');--> statement-breakpoint
CREATE TYPE "public"."recipient_type" AS ENUM('CANDIDATE', 'DEPARTMENT');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');--> statement-breakpoint
CREATE TABLE "delivery_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"provider" text NOT NULL,
	"provider_idempotency_key" text NOT NULL,
	"provider_reference" text,
	"status" "delivery_status" DEFAULT 'PENDING' NOT NULL,
	"error_code" text,
	"error_message" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "attempt_notification_reference" UNIQUE("id","notification_id"),
	CONSTRAINT "positive_delivery_attempt" CHECK ("delivery_attempts"."attempt_number" > 0)
);
--> statement-breakpoint
CREATE TABLE "delivery_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"attempt_id" uuid,
	"provider" text NOT NULL,
	"provider_event_id" text NOT NULL,
	"provider_reference" text,
	"status" "delivery_status" NOT NULL,
	"payload" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "department_webhooks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"secret_reference" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"correlation_id" uuid NOT NULL,
	"recipient_type" "recipient_type" NOT NULL,
	"recipient_id" text NOT NULL,
	"candidate_id" uuid,
	"webhook_id" uuid,
	"notification_type" text NOT NULL,
	"business_reference" text NOT NULL,
	"channel" "notification_channel" NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "notification_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivery_deadline" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_attempts_nonnegative" CHECK ("notifications"."attempts" >= 0),
	CONSTRAINT "valid_notification_recipient" CHECK ((
        "notifications"."recipient_type" = 'CANDIDATE'
        AND "notifications"."candidate_id" IS NOT NULL
        AND "notifications"."recipient_id" = "notifications"."candidate_id"::text
        AND "notifications"."webhook_id" IS NULL
        AND "notifications"."channel" IN ('SMS', 'WHATSAPP')
      ) OR (
        "notifications"."recipient_type" = 'DEPARTMENT'
        AND "notifications"."webhook_id" IS NOT NULL
        AND "notifications"."candidate_id" IS NULL
        AND "notifications"."channel" = 'WEBHOOK'
      )),
	CONSTRAINT "delivered_notification_timestamp" CHECK ("notifications"."status" <> 'DELIVERED'
      OR "notifications"."delivered_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "recipient_contacts" (
	"candidate_id" uuid PRIMARY KEY NOT NULL,
	"phone" text,
	"whatsapp_number" text,
	"source_version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positive_contact_version" CHECK ("recipient_contacts"."source_version" > 0)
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
ALTER TABLE "delivery_attempts" ADD CONSTRAINT "delivery_attempts_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_receipts" ADD CONSTRAINT "delivery_receipts_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_receipts" ADD CONSTRAINT "delivery_receipts_attempt_id_notification_id_delivery_attempts_id_notification_id_fk" FOREIGN KEY ("attempt_id","notification_id") REFERENCES "public"."delivery_attempts"("id","notification_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_candidate_id_recipient_contacts_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."recipient_contacts"("candidate_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_webhook_id_department_webhooks_id_fk" FOREIGN KEY ("webhook_id") REFERENCES "public"."department_webhooks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_attempt_unique" ON "delivery_attempts" USING btree ("notification_id","attempt_number");--> statement-breakpoint
CREATE INDEX "delivery_provider_reference_idx" ON "delivery_attempts" USING btree ("provider","provider_reference");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_receipt_unique" ON "delivery_receipts" USING btree ("provider","provider_event_id");--> statement-breakpoint
CREATE INDEX "receipt_notification_idx" ON "delivery_receipts" USING btree ("notification_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "department_webhook_unique" ON "department_webhooks" USING btree ("department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_dedupe_unique" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE UNIQUE INDEX "recipient_business_notification_unique" ON "notifications" USING btree ("recipient_type","recipient_id","notification_type","business_reference","channel");--> statement-breakpoint
CREATE INDEX "notification_pending_idx" ON "notifications" USING btree ("status","channel","next_attempt_at");--> statement-breakpoint
CREATE INDEX "notification_lease_idx" ON "notifications" USING btree ("status","lease_expires_at");--> statement-breakpoint
CREATE INDEX "notification_deadline_idx" ON "notifications" USING btree ("status","delivery_deadline");--> statement-breakpoint
CREATE INDEX "notification_recipient_idx" ON "notifications" USING btree ("recipient_id","status");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox_events" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "outbox_lease_idx" ON "outbox_events" USING btree ("status","lease_expires_at");