CREATE TABLE "whatsapp_contingency_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"inbound_message_id" uuid NOT NULL,
	"reason" varchar(32) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"taken_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "whatsapp_outbound_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"body" text NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_until" timestamp with time zone,
	"failure_code" varchar(32),
	"message_id" uuid,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "whatsapp_inbound_jobs" ADD COLUMN "claims" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_inbound_jobs" ADD COLUMN "first_taken_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_contingency_replies_inbound" ON "whatsapp_contingency_replies" USING btree ("inbound_message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_outbound_jobs_key" ON "whatsapp_outbound_jobs" USING btree ("tenant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "whatsapp_outbound_jobs_due" ON "whatsapp_outbound_jobs" USING btree ("status","run_at");--> statement-breakpoint
CREATE INDEX "whatsapp_outbound_jobs_session" ON "whatsapp_outbound_jobs" USING btree ("session_id","created_at");