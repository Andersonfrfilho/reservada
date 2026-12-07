-- Spec 007 (T5.2): post-sale milestones per reservation, opt-outs, and the last send of each Evolution line. Additive.
--
-- ROLLBACK:
--   DROP TABLE "post_sale_messages"; DROP TABLE "post_sale_opt_outs"; ALTER TABLE "evolution_lines" DROP COLUMN "last_sent_at";
--   Then delete the journal entry and snapshot of this migration.
CREATE TABLE "post_sale_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"milestone" varchar(30) NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"status" varchar(20) NOT NULL,
	"reason" varchar(200),
	"line_id" uuid,
	"sent_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_sale_opt_outs" (
	"tenant_id" uuid NOT NULL,
	"phone" varchar(20) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_sale_opt_outs_tenant_id_phone_pk" PRIMARY KEY("tenant_id","phone")
);
--> statement-breakpoint
ALTER TABLE "evolution_lines" ADD COLUMN "last_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "post_sale_messages" ADD CONSTRAINT "post_sale_messages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_sale_messages" ADD CONSTRAINT "post_sale_messages_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_sale_opt_outs" ADD CONSTRAINT "post_sale_opt_outs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "post_sale_messages_reservation_milestone" ON "post_sale_messages" USING btree ("reservation_id","milestone");--> statement-breakpoint
CREATE INDEX "post_sale_messages_tenant_scheduled_idx" ON "post_sale_messages" USING btree ("tenant_id","scheduled_for");