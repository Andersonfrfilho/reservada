CREATE TABLE "company_stripe_connections" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"environment" varchar(20) NOT NULL,
	"sealed_secret_key" text NOT NULL,
	"publishable_key" varchar(200) NOT NULL,
	"sealed_webhook_secret" text,
	"methods" jsonb DEFAULT '["card"]'::jsonb NOT NULL,
	"last_tested_at" timestamp with time zone,
	"last_test_status" varchar(20),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_stripe_connections" ADD CONSTRAINT "company_stripe_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;