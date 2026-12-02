ALTER TABLE "whatsapp_outbound_jobs" ALTER COLUMN "session_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_outbound_jobs" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_outbound_jobs" ADD COLUMN "kind" varchar(16) DEFAULT 'text' NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_outbound_jobs" ADD COLUMN "reservation_id" uuid;--> statement-breakpoint
ALTER TABLE "whatsapp_outbound_jobs" ADD COLUMN "template_name" varchar(100);