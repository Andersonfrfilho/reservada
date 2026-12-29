CREATE TABLE "stock_chalet_plans" (
	"resource_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lines" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"unit" varchar(20) NOT NULL,
	"kind" varchar(14) NOT NULL,
	"minimum" integer NOT NULL,
	CONSTRAINT "stock_items_kind_check" CHECK ("stock_items"."kind" IN ('consumable', 'reusable')),
	CONSTRAINT "stock_items_minimum_check" CHECK ("stock_items"."minimum" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"kind" varchar(14) NOT NULL,
	"quantity" integer NOT NULL,
	"from_resource_id" uuid,
	"to_resource_id" uuid,
	"reservation_id" uuid,
	"request_id" uuid,
	"note" varchar(240) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_quantity_check" CHECK ("stock_movements"."quantity" > 0),
	CONSTRAINT "stock_movements_kind_check" CHECK ("stock_movements"."kind" IN ('entry', 'exit', 'loss', 'adjust_in', 'adjust_out', 'transfer', 'consumption', 'damage', 'missing'))
);
--> statement-breakpoint
CREATE TABLE "stock_stay_checks" (
	"reservation_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplied" jsonb NOT NULL,
	"returned" jsonb,
	"prepared_by" uuid NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_by" uuid,
	"checked_at" timestamp with time zone,
	CONSTRAINT "stock_stay_checks_reservation_id_resource_id_pk" PRIMARY KEY("reservation_id","resource_id")
);
--> statement-breakpoint
ALTER TABLE "stock_chalet_plans" ADD CONSTRAINT "stock_chalet_plans_resource_id_bookable_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."bookable_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_chalet_plans" ADD CONSTRAINT "stock_chalet_plans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_item_id_stock_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."stock_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_from_resource_id_bookable_resources_id_fk" FOREIGN KEY ("from_resource_id") REFERENCES "public"."bookable_resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_to_resource_id_bookable_resources_id_fk" FOREIGN KEY ("to_resource_id") REFERENCES "public"."bookable_resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_stay_checks" ADD CONSTRAINT "stock_stay_checks_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_stay_checks" ADD CONSTRAINT "stock_stay_checks_resource_id_bookable_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."bookable_resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_stay_checks" ADD CONSTRAINT "stock_stay_checks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_items_tenant_name_unique" ON "stock_items" USING btree ("tenant_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_tenant_request_unique" ON "stock_movements" USING btree ("tenant_id","request_id");--> statement-breakpoint
CREATE INDEX "stock_movements_item_idx" ON "stock_movements" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "stock_movements_tenant_created_idx" ON "stock_movements" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_stay_checks_open_resource_unique" ON "stock_stay_checks" USING btree ("resource_id") WHERE "stock_stay_checks"."checked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "stock_stay_checks_tenant_idx" ON "stock_stay_checks" USING btree ("tenant_id");