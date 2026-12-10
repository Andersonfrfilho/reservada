-- Spec 007 (T1.9): the automatic offer and coupon share a hold quoted, and the Reservada-only settings of an offer (stacking with a coupon).
--
-- ROLLBACK:
--   ALTER TABLE "reservations" DROP CONSTRAINT "reservations_offer_check";
--   ALTER TABLE "reservations" DROP COLUMN "list_price_cents", DROP COLUMN "offer_campaign_id", DROP COLUMN "offer_name", DROP COLUMN "offer_discount_cents", DROP COLUMN "coupon_discount_cents";
--   DROP TABLE "campaign_offer_settings";
--   Then delete the journal entry and snapshot of 0052.
CREATE TABLE "campaign_offer_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"stacks_with_coupon" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "list_price_cents" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "offer_campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "offer_name" varchar(120);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "offer_discount_cents" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "coupon_discount_cents" integer;--> statement-breakpoint
ALTER TABLE "campaign_offer_settings" ADD CONSTRAINT "campaign_offer_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_offer_settings_tenant_campaign_unique" ON "campaign_offer_settings" USING btree ("tenant_id","campaign_id");--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_offer_check" CHECK (("reservations"."offer_campaign_id" IS NULL) = ("reservations"."offer_discount_cents" IS NULL) AND ("reservations"."offer_campaign_id" IS NULL) = ("reservations"."offer_name" IS NULL) AND ("reservations"."offer_discount_cents" IS NULL OR "reservations"."offer_discount_cents" >= 0));