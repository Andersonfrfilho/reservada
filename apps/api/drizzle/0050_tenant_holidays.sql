-- Spec 007 (T1.4): municipal and company holidays per tenant (national ones come from @adatechnology/holidays).
--
-- ROLLBACK: DROP TABLE "tenant_holidays"; (additive migration; the table holds only data the company typed in).

CREATE TABLE "tenant_holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"date" date NOT NULL,
	"name" varchar(80) NOT NULL,
	"is_recurring" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_holidays" ADD CONSTRAINT "tenant_holidays_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_holidays_tenant_date_unique" ON "tenant_holidays" USING btree ("tenant_id","date");--> statement-breakpoint
CREATE INDEX "tenant_holidays_tenant_idx" ON "tenant_holidays" USING btree ("tenant_id");