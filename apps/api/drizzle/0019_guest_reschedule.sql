ALTER TABLE "reservations" ADD COLUMN "guest_reschedule_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "guest_reschedule_min_days" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "guest_reschedule_max_changes" integer DEFAULT 2 NOT NULL;