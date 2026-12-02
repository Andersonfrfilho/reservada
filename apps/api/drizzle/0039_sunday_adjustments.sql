CREATE TABLE "visit_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" varchar(12) NOT NULL,
	"guest_name" varchar(120) NOT NULL,
	"guest_phone" varchar(20) NOT NULL,
	"event_date" date NOT NULL,
	"guests" integer NOT NULL,
	"occasion_kind" varchar(20) NOT NULL,
	"occasion_note" varchar(120),
	"visit_date" date,
	"visit_time" varchar(5),
	"message" text DEFAULT '' NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"status_note" text DEFAULT '' NOT NULL,
	"privacy_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visit_requests_code_unique" UNIQUE("code"),
	CONSTRAINT "visit_requests_status_check" CHECK ("visit_requests"."status" IN ('pending', 'confirmed', 'declined')),
	CONSTRAINT "visit_requests_guests_check" CHECK ("visit_requests"."guests" > 0)
);
--> statement-breakpoint
ALTER TABLE "booking_seasons" ADD COLUMN "campaign_line" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "visit_requests" ADD CONSTRAINT "visit_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visit_requests_tenant_status_idx" ON "visit_requests" USING btree ("tenant_id","status","created_at");