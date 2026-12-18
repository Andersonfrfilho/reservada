ALTER TABLE "service_invoices" ALTER COLUMN "charge_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "service_description" text;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN "service_items" jsonb;