ALTER TABLE "reservation_companions" ADD COLUMN "document_kind" varchar(10);--> statement-breakpoint
ALTER TABLE "reservation_companions" ADD COLUMN "document_value" varchar(20);--> statement-breakpoint
ALTER TABLE "reservation_companions" ADD COLUMN "phone" varchar(20);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_kind" varchar(10) DEFAULT 'person' NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_cnpj" varchar(14);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_legal_name" varchar(200);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_trade_name" varchar(200);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_cnpj_status" varchar(40);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_cnpj_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "billing_address" jsonb;--> statement-breakpoint
CREATE INDEX "reservations_tenant_billing_idx" ON "reservations" USING btree ("tenant_id","billing_kind");--> statement-breakpoint
ALTER TABLE "reservation_companions" ADD CONSTRAINT "reservation_companions_document_kind_check" CHECK ("reservation_companions"."document_kind" IS NULL OR "reservation_companions"."document_kind" IN ('cpf', 'cnpj', 'rg'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_billing_kind_check" CHECK ("reservations"."billing_kind" IN ('person', 'company'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_billing_company_check" CHECK ("reservations"."billing_kind" = 'person' OR ("reservations"."billing_cnpj" IS NOT NULL AND "reservations"."billing_legal_name" IS NOT NULL));