-- Spec 007 (T6.2): NFS-e through the company's Asaas account (fiscal settings and one note per paid charge). Additive.
--
-- ROLLBACK:
--   DROP TABLE "service_invoices"; DROP TABLE "company_fiscal_settings";
--   Then delete the journal entry and snapshot of 0058.
CREATE TABLE "company_fiscal_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"is_auto_issue_enabled" boolean DEFAULT false NOT NULL,
	"municipal_service_code" varchar(20) DEFAULT '' NOT NULL,
	"municipal_service_name" varchar(200) DEFAULT '' NOT NULL,
	"service_description" varchar(500) DEFAULT '' NOT NULL,
	"cnae" varchar(10) DEFAULT '' NOT NULL,
	"is_simples_nacional" boolean DEFAULT true NOT NULL,
	"iss_rate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"is_iss_retained" boolean DEFAULT false NOT NULL,
	"nbs_code" varchar(20) DEFAULT '' NOT NULL,
	"tax_situation_code" varchar(10) DEFAULT '' NOT NULL,
	"tax_classification_code" varchar(20) DEFAULT '' NOT NULL,
	"operation_indicator_code" varchar(20) DEFAULT '' NOT NULL,
	"provider_synced_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"charge_id" uuid NOT NULL,
	"provider_invoice_id" varchar(60),
	"status" varchar(30) NOT NULL,
	"status_description" varchar(500),
	"amount_cents" integer NOT NULL,
	"number" varchar(40),
	"validation_code" varchar(80),
	"pdf_object_key" text,
	"xml_object_key" text,
	"origin" varchar(20) NOT NULL,
	"requested_by" uuid,
	"authorized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD CONSTRAINT "company_fiscal_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD CONSTRAINT "service_invoices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD CONSTRAINT "service_invoices_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "service_invoices_charge_unique" ON "service_invoices" USING btree ("charge_id");--> statement-breakpoint
CREATE INDEX "service_invoices_tenant_created_idx" ON "service_invoices" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "service_invoices_reservation_idx" ON "service_invoices" USING btree ("reservation_id");