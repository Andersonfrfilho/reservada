ALTER TABLE "company_fiscal_settings" ADD COLUMN "environment" varchar(20) DEFAULT 'homologacao' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "municipality_ibge_code" varchar(7) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "simples_option" varchar(1) DEFAULT '3' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "simples_regime" varchar(1) DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "national_tax_code" varchar(6) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "dps_series" varchar(5) DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "next_dps_number" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "production_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "production_confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "company_fiscal_settings" ADD COLUMN "final_consumer_indicator" varchar(1) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "access_key" varchar(60);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "dps_series" varchar(5);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "dps_number" varchar(15);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "environment" varchar(20);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "rejection_code" varchar(40);--> statement-breakpoint
UPDATE "service_invoices" SET "status" = 'failed', "status_description" = 'Nota do emissor anterior (Asaas) que não chegou a ser confirmada. Confira no portal do município; ela não é emitida de novo por aqui.', "updated_at" = now() WHERE "status" IN ('requested', 'scheduled', 'synchronized', 'error');--> statement-breakpoint
UPDATE "service_invoices" SET "status" = 'cancelled', "status_description" = 'Cancelamento pedido no emissor anterior (Asaas). Confira no portal do município.', "updated_at" = now() WHERE "status" = 'processing_cancellation';
