ALTER TABLE "advance_orders" ADD COLUMN "prepared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stock_items" ADD COLUMN "ingredient_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "order_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_id_advance_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."advance_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_items_tenant_ingredient_unique" ON "stock_items" USING btree ("tenant_id","ingredient_id");