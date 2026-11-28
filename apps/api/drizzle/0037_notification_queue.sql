CREATE TABLE "notification_queue_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"delivery_id" uuid NOT NULL,
	"notification_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"channel" varchar(16) NOT NULL,
	"attempt" integer NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"claims" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "notification_queue_jobs_delivery_attempt" ON "notification_queue_jobs" USING btree ("delivery_id","attempt");--> statement-breakpoint
CREATE INDEX "notification_queue_jobs_ready" ON "notification_queue_jobs" USING btree ("status","run_at");