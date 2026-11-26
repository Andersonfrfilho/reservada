-- Both tables were created at boot by ad-hoc code before; IF NOT EXISTS keeps databases that already have them untouched.
CREATE TABLE IF NOT EXISTS "welcome_sticker_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"send_mode" varchar(20) DEFAULT 'first_contact' NOT NULL CHECK ("send_mode" IN ('first_contact', 'every_session')),
	"media_id" uuid,
	"source_key" varchar(80),
	"generated_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "welcome_sticker_deliveries" (
	"tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
	"phone" varchar(32) NOT NULL,
	"first_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	PRIMARY KEY("tenant_id","phone")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "whatsapp_media_objects" (
	"key" text PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"mime_type" varchar(128) NOT NULL,
	"size_bytes" integer NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "whatsapp_media_objects_tenant_idx" ON "whatsapp_media_objects" USING btree ("tenant_id");
