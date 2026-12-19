CREATE TABLE "guest_google_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"guest_account_id" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'connected' NOT NULL,
	"account_hint" varchar(120),
	"calendar_id" varchar(300),
	"sealed_refresh_token" text NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_error" varchar(40),
	"next_reconcile_at" timestamp with time zone DEFAULT now() + interval '1 day' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guest_google_events" (
	"connection_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"content_hash" varchar(32) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guest_google_events_connection_id_reservation_id_pk" PRIMARY KEY("connection_id","reservation_id")
);
--> statement-breakpoint
CREATE TABLE "guest_google_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"guest_account_id" uuid NOT NULL,
	"kind" varchar(12) NOT NULL,
	"reservation_id" uuid,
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
ALTER TABLE "guest_google_connections" ADD CONSTRAINT "guest_google_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_google_connections" ADD CONSTRAINT "guest_google_connections_guest_account_id_guest_accounts_id_fk" FOREIGN KEY ("guest_account_id") REFERENCES "public"."guest_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_google_events" ADD CONSTRAINT "guest_google_events_connection_id_guest_google_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."guest_google_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_google_jobs" ADD CONSTRAINT "guest_google_jobs_connection_id_guest_google_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."guest_google_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "guest_google_connections_account" ON "guest_google_connections" USING btree ("tenant_id","guest_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "guest_google_jobs_pending" ON "guest_google_jobs" USING btree ("connection_id","dedupe_key") WHERE "guest_google_jobs"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "guest_google_jobs_due" ON "guest_google_jobs" USING btree ("status","next_attempt_at");