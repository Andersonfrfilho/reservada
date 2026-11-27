CREATE TABLE "reservation_addons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"label" varchar(160) NOT NULL,
	"price_cents" integer,
	"quantity" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_occasion_kind_check";--> statement-breakpoint
ALTER TABLE "reservation_addons" ADD CONSTRAINT "reservation_addons_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_addons" ADD CONSTRAINT "reservation_addons_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reservation_addons_reservation_product_idx" ON "reservation_addons" USING btree ("reservation_id","product_id");--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_occasion_kind_check" CHECK ("reservations"."occasion_kind" IS NULL OR "reservations"."occasion_kind" IN ('birthday', 'proposal', 'honeymoon', 'celebration', 'other'));