-- Spec 007 (T5.1): post-sale WhatsApp lines on the company's Evolution server (instance token sealed). Additive.
--
-- ROLLBACK:
--   DROP TABLE "evolution_lines";
--   Then delete the journal entry and snapshot of 0056.
CREATE TABLE "evolution_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"label" varchar(60) NOT NULL,
	"purpose" varchar(30) DEFAULT 'post_sale' NOT NULL,
	"instance_name" varchar(80) NOT NULL,
	"sealed_token" text NOT NULL,
	"number_last_digits" varchar(4),
	"connected_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evolution_lines_instance_name_unique" UNIQUE("instance_name")
);
--> statement-breakpoint
ALTER TABLE "evolution_lines" ADD CONSTRAINT "evolution_lines_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evolution_lines_tenant_idx" ON "evolution_lines" USING btree ("tenant_id");