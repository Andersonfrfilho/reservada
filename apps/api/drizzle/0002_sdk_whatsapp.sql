CREATE TABLE "whatsapp_inbound_jobs" (
	"job_id" text PRIMARY KEY NOT NULL,
	"conversation_key" text NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"taken_until" timestamp with time zone,
	"last_error" text
);
--> statement-breakpoint
CREATE TABLE "whatsapp_webhook_nonces" (
	"key" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "advance_orders" DROP CONSTRAINT "advance_orders_conversation_id_conversations_id_fk";
--> statement-breakpoint
-- Old conversation ids mean nothing to the WhatsApp module; the order keeps its contact.
UPDATE "advance_orders" SET "conversation_id" = NULL;--> statement-breakpoint
ALTER TABLE "conversations" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inbound_messages" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "messages" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "conversations" CASCADE;--> statement-breakpoint
DROP TABLE "inbound_messages" CASCADE;--> statement-breakpoint
DROP TABLE "messages" CASCADE;--> statement-breakpoint
CREATE INDEX "whatsapp_inbound_jobs_run_at" ON "whatsapp_inbound_jobs" USING btree ("run_at");--> statement-breakpoint
CREATE INDEX "whatsapp_inbound_jobs_conversation" ON "whatsapp_inbound_jobs" USING btree ("conversation_key","created_at");