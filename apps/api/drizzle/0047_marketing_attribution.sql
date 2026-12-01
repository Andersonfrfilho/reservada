CREATE TABLE "marketing_attributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" varchar(8) NOT NULL,
	"kind" varchar(16) DEFAULT 'site' NOT NULL,
	"utm_source" varchar(200),
	"utm_medium" varchar(200),
	"utm_campaign" varchar(200),
	"utm_term" varchar(200),
	"utm_content" varchar(200),
	"gclid" varchar(200),
	"gbraid" varchar(200),
	"wbraid" varchar(200),
	"fbclid" varchar(200),
	"landing_path" varchar(200),
	"ctwa_clid" varchar(300),
	"referral_source_id" varchar(100),
	"referral_source_type" varchar(40),
	"referral_source_url" varchar(500),
	"referral_headline" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "marketing_conversion_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"event_id" varchar(64) NOT NULL,
	"event_name" varchar(40) NOT NULL,
	"entity_kind" varchar(20) NOT NULL,
	"entity_id" uuid NOT NULL,
	"meta_browser_id" varchar(200),
	"meta_click_id" varchar(200),
	"event_time" timestamp with time zone DEFAULT now() NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_until" timestamp with time zone,
	"last_error" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "whatsapp_conversation_attributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"session_id" uuid,
	"phone" varchar(32) NOT NULL,
	"attribution_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "advance_orders" ADD COLUMN "attribution_id" uuid;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "attribution_id" uuid;--> statement-breakpoint
ALTER TABLE "whatsapp_conversation_attributions" ADD CONSTRAINT "whatsapp_conversation_attributions_attribution_id_marketing_attributions_id_fk" FOREIGN KEY ("attribution_id") REFERENCES "public"."marketing_attributions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "marketing_attributions_code" ON "marketing_attributions" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "marketing_conversion_jobs_event" ON "marketing_conversion_jobs" USING btree ("tenant_id","event_id");--> statement-breakpoint
CREATE INDEX "marketing_conversion_jobs_due" ON "marketing_conversion_jobs" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_conversation_attributions_pair" ON "whatsapp_conversation_attributions" USING btree ("tenant_id","phone","attribution_id");--> statement-breakpoint
CREATE INDEX "whatsapp_conversation_attributions_phone" ON "whatsapp_conversation_attributions" USING btree ("tenant_id","phone","created_at");