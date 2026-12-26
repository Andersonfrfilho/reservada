-- Spec 007: a company may have several properties in the channel manager (one row each) and every room link says which one it belongs to. No data is lost.
-- The row that already exists gets `id` = `tenant_id` on purpose: its secrets were sealed with the company id as authenticated data (they stay readable without
-- being sealed again) and a `channel_push` job queued before the deploy, whose reference is the company id, still finds its connection.
--
-- ROLLBACK (only while no company has two properties; otherwise disconnect the extra ones in the panel first, and a row whose id is not the tenant_id has to be connected again, its secrets are sealed with both ids):
--   DROP INDEX "channel_room_links_connection_room_unique"; ALTER TABLE "channel_room_links" DROP COLUMN "connection_id";
--   CREATE UNIQUE INDEX "channel_room_links_room_unique" ON "channel_room_links" ("tenant_id","external_room_id");
--   DROP INDEX "channel_connections_tenant_property_unique"; ALTER TABLE "channel_connections" DROP COLUMN "id"; ALTER TABLE "channel_connections" ADD PRIMARY KEY ("tenant_id");
--   Then delete the journal entry and snapshot of 0080.
ALTER TABLE "channel_connections" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
UPDATE "channel_connections" SET "id" = "tenant_id";--> statement-breakpoint
ALTER TABLE "channel_connections" DROP CONSTRAINT "channel_connections_pkey";--> statement-breakpoint
ALTER TABLE "channel_connections" ADD PRIMARY KEY ("id");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_connections_tenant_property_unique" ON "channel_connections" USING btree ("tenant_id","property_id");--> statement-breakpoint
ALTER TABLE "channel_room_links" ADD COLUMN "connection_id" uuid;--> statement-breakpoint
-- A link without a connection sells nothing (disconnecting always removed both), so there is nothing to keep it for.
DELETE FROM "channel_room_links" WHERE NOT EXISTS (SELECT 1 FROM "channel_connections" WHERE "channel_connections"."tenant_id" = "channel_room_links"."tenant_id");--> statement-breakpoint
UPDATE "channel_room_links" SET "connection_id" = "tenant_id";--> statement-breakpoint
ALTER TABLE "channel_room_links" ALTER COLUMN "connection_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "channel_room_links" ADD CONSTRAINT "channel_room_links_connection_id_channel_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."channel_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
DROP INDEX "channel_room_links_room_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "channel_room_links_connection_room_unique" ON "channel_room_links" USING btree ("connection_id","external_room_id");
