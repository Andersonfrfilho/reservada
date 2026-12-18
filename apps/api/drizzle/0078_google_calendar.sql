CREATE TABLE "google_calendar_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'connected' NOT NULL,
	"account_hint" varchar(120),
	"calendar_id" varchar(300),
	"sealed_refresh_token" text NOT NULL,
	"kinds" jsonb NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_error" varchar(40),
	"next_reconcile_at" timestamp with time zone DEFAULT now() + interval '1 day' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_calendar_events" (
	"connection_id" uuid NOT NULL,
	"entity_type" varchar(20) NOT NULL,
	"entity_id" uuid NOT NULL,
	"event_key" varchar(60) NOT NULL,
	"content_hash" varchar(32) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_calendar_events_connection_id_entity_id_event_key_pk" PRIMARY KEY("connection_id","entity_id","event_key")
);
--> statement-breakpoint
CREATE TABLE "google_calendar_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"kind" varchar(12) NOT NULL,
	"entity_type" varchar(20),
	"entity_id" uuid,
	"dedupe_key" varchar(80) NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_until" timestamp with time zone,
	"last_error" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "google_calendar_connections" ADD CONSTRAINT "google_calendar_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_calendar_events" ADD CONSTRAINT "google_calendar_events_connection_id_google_calendar_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."google_calendar_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_calendar_jobs" ADD CONSTRAINT "google_calendar_jobs_connection_id_google_calendar_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."google_calendar_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "google_calendar_connections_user" ON "google_calendar_connections" USING btree ("tenant_id","user_id");--> statement-breakpoint
CREATE INDEX "google_calendar_events_entity" ON "google_calendar_events" USING btree ("connection_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "google_calendar_jobs_pending" ON "google_calendar_jobs" USING btree ("connection_id","dedupe_key") WHERE "google_calendar_jobs"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "google_calendar_jobs_due" ON "google_calendar_jobs" USING btree ("status","next_attempt_at");