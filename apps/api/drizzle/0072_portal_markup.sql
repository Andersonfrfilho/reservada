-- Spec 007: markup on the prices sent to the portals and the portals' commission table. Additive; 0 / null keep today's behavior.
--
-- ROLLBACK:
--   ALTER TABLE "channel_connections" DROP COLUMN "portal_markup_basis_points", DROP COLUMN "portal_commissions";
--   Then delete the journal entry and snapshot of this migration.
ALTER TABLE "channel_connections" ADD COLUMN "portal_markup_basis_points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "channel_connections" ADD COLUMN "portal_commissions" jsonb;
