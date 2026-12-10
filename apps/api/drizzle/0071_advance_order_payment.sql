ALTER TABLE "advance_orders" ADD COLUMN "payment_mode" varchar(10) DEFAULT 'on_site' NOT NULL;--> statement-breakpoint
ALTER TABLE "advance_orders" ADD COLUMN "payment_method" varchar(10);--> statement-breakpoint
ALTER TABLE "advance_orders" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "advance_orders" ADD CONSTRAINT "advance_orders_payment_mode_check" CHECK ("advance_orders"."payment_mode" IN ('on_site', 'online'));--> statement-breakpoint
ALTER TABLE "advance_orders" ADD CONSTRAINT "advance_orders_payment_method_check" CHECK ("advance_orders"."payment_method" IS NULL OR "advance_orders"."payment_method" IN ('pix', 'card'));