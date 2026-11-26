ALTER TABLE "reservations" ADD COLUMN "reserved_time" varchar(5);--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_kind_check";--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_kind_check" CHECK ("reservations"."kind" IN ('lodging', 'event', 'restaurant'));--> statement-breakpoint
ALTER TABLE "advance_orders" ADD COLUMN "channel" varchar(20) DEFAULT 'whatsapp' NOT NULL;--> statement-breakpoint
ALTER TABLE "advance_orders" ADD COLUMN "reservation_id" uuid;--> statement-breakpoint
ALTER TABLE "advance_orders" ADD CONSTRAINT "advance_orders_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advance_orders" ADD CONSTRAINT "advance_orders_channel_check" CHECK ("advance_orders"."channel" IN ('whatsapp', 'site'));--> statement-breakpoint
CREATE INDEX "advance_orders_reservation_idx" ON "advance_orders" USING btree ("reservation_id");--> statement-breakpoint
ALTER TABLE "advance_order_items" ADD COLUMN "note" varchar(200) DEFAULT '' NOT NULL;
