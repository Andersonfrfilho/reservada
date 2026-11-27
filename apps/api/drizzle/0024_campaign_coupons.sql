CREATE TABLE "campaign_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"customer_id" uuid,
	"name" varchar(120),
	"phone" varchar(20) NOT NULL,
	"email_key" varchar(200) NOT NULL,
	"coupon_code" varchar(24) NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coupon_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"title" varchar(120) DEFAULT '' NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"discount_percent" integer DEFAULT 10 NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"coupon_code" varchar(24) NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"terms" text DEFAULT '' NOT NULL,
	"lead_tag" varchar(30) DEFAULT 'cupom-inauguracao' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupon_campaigns_discount_check" CHECK ("coupon_campaigns"."discount_percent" BETWEEN 1 AND 100)
);
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "coupon_code" varchar(24);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "coupon_discount_percent" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "discounted_price_cents" integer;--> statement-breakpoint
ALTER TABLE "campaign_leads" ADD CONSTRAINT "campaign_leads_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_leads" ADD CONSTRAINT "campaign_leads_campaign_id_coupon_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."coupon_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_campaigns" ADD CONSTRAINT "coupon_campaigns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_leads_campaign_phone_unique" ON "campaign_leads" USING btree ("campaign_id","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_leads_campaign_email_unique" ON "campaign_leads" USING btree ("campaign_id","email_key");--> statement-breakpoint
CREATE INDEX "campaign_leads_tenant_created_idx" ON "campaign_leads" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "coupon_campaigns_tenant_unique" ON "coupon_campaigns" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coupon_campaigns_tenant_code_unique" ON "coupon_campaigns" USING btree ("tenant_id","coupon_code");