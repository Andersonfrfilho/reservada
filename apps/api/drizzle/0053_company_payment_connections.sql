-- Spec 007 (T3.1): the company's Asaas account (key and webhook token sealed with the secret envelope). Additive; no row = payments off.
--
-- ROLLBACK:
--   DROP TABLE "company_payment_connections";
--   Then delete the journal entry and snapshot of 0053.
CREATE TABLE "company_payment_connections" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"provider" varchar(30) NOT NULL,
	"environment" varchar(20) NOT NULL,
	"sealed_api_key" text NOT NULL,
	"sealed_webhook_token" text,
	"last_tested_at" timestamp with time zone,
	"last_test_status" varchar(20),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_payment_connections" ADD CONSTRAINT "company_payment_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;