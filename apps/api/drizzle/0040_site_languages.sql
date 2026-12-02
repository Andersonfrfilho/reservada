CREATE TABLE "entity_translations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"entity_type" varchar(40) NOT NULL,
	"entity_key" varchar(120) NOT NULL,
	"locale" varchar(10) NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entity_translations_locale_check" CHECK ("entity_translations"."locale" IN ('en', 'es', 'zh-CN'))
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "locale" varchar(10);--> statement-breakpoint
ALTER TABLE "guest_accounts" ADD COLUMN "locale" varchar(10) DEFAULT 'pt-BR' NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "locale" varchar(10) DEFAULT 'pt-BR' NOT NULL;--> statement-breakpoint
ALTER TABLE "visit_requests" ADD COLUMN "locale" varchar(10) DEFAULT 'pt-BR' NOT NULL;--> statement-breakpoint
ALTER TABLE "entity_translations" ADD CONSTRAINT "entity_translations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entity_translations_unique" ON "entity_translations" USING btree ("tenant_id","entity_type","entity_key","locale");