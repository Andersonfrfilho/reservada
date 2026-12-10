-- Spec 007 (T1.1): reservation holds. `awaiting_payment` (hold with `hold_expires_at`) and `expired`; channel `ota` with the portal's own id.
-- Holds count as occupying: the exclusion constraint and the claims trigger now cover status IN ('awaiting_payment', 'confirmed').
--
-- ROLLBACK (run in this order; holds and portal rows have no meaning before this migration):
--   UPDATE "reservations" SET "status" = 'cancelled' WHERE "status" IN ('awaiting_payment', 'expired');
--   DELETE FROM "reservations" WHERE "channel" = 'ota';
--   DROP INDEX "reservations_tenant_external_unique";
--   ALTER TABLE "reservations" DROP CONSTRAINT "reservations_hold_expires_check", DROP CONSTRAINT "reservations_external_check",
--     DROP CONSTRAINT "reservations_status_check", DROP CONSTRAINT "reservations_channel_check", DROP CONSTRAINT "reservations_no_overlap";
--   ALTER TABLE "reservations" DROP COLUMN "hold_expires_at", DROP COLUMN "external_source", DROP COLUMN "external_reference";
--   ALTER TABLE "reservations" ADD CONSTRAINT "reservations_status_check" CHECK ("status" IN ('pending', 'confirmed', 'refused', 'cancelled'));
--   ALTER TABLE "reservations" ADD CONSTRAINT "reservations_channel_check" CHECK ("channel" IN ('whatsapp', 'site', 'panel'));
--   ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_overlap" EXCLUDE USING gist ("tenant_id" WITH =, "package_id" WITH =,
--     (daterange("check_in", CASE WHEN "kind" = 'lodging' THEN "check_out" ELSE COALESCE("check_out", "check_in") + 1 END, '[)')) WITH &&)
--     WHERE ("status" = 'confirmed' AND "package_id" IS NOT NULL AND ("kind" <> 'lodging' OR "check_out" IS NOT NULL));
--   Then recreate "reservation_resource_claims_sync" from drizzle/0023_package_resources.sql (status = 'confirmed') and run
--   UPDATE "reservations" SET "status" = "status" WHERE "status" = 'confirmed' AND "package_id" IS NOT NULL;
--   Finally delete the journal entry and snapshot of 0049.
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_status_check";--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_channel_check";--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "hold_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "external_source" varchar(40);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "external_reference" varchar(80);--> statement-breakpoint
CREATE UNIQUE INDEX "reservations_tenant_external_unique" ON "reservations" USING btree ("tenant_id","external_source","external_reference") WHERE "reservations"."external_reference" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_hold_expires_check" CHECK ("reservations"."status" <> 'awaiting_payment' OR "reservations"."hold_expires_at" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_external_check" CHECK (("reservations"."external_source" IS NULL) = ("reservations"."external_reference" IS NULL));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_status_check" CHECK ("reservations"."status" IN ('pending', 'awaiting_payment', 'confirmed', 'expired', 'refused', 'cancelled'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_channel_check" CHECK ("reservations"."channel" IN ('whatsapp', 'site', 'panel', 'ota'));

-- Same range and conditions as 0010, but a hold also occupies its dates.
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_no_overlap";--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_overlap" EXCLUDE USING gist (
	"tenant_id" WITH =,
	"package_id" WITH =,
	(daterange("check_in", CASE WHEN "kind" = 'lodging' THEN "check_out" ELSE COALESCE("check_out", "check_in") + 1 END, '[)')) WITH &&
) WHERE ("status" IN ('awaiting_payment', 'confirmed') AND "package_id" IS NOT NULL AND ("kind" <> 'lodging' OR "check_out" IS NOT NULL));--> statement-breakpoint
-- Same body as 0023; only the status test changes. The trigger itself (fires on status changes) stays.
CREATE OR REPLACE FUNCTION "reservation_resource_claims_sync"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	DELETE FROM "reservation_resource_claims" WHERE "reservation_id" = NEW."id";
	IF NEW."status" IN ('awaiting_payment', 'confirmed') AND NEW."package_id" IS NOT NULL AND NEW."kind" IN ('lodging', 'event') AND (NEW."kind" <> 'lodging' OR NEW."check_out" IS NOT NULL) THEN
		INSERT INTO "reservation_resource_claims" ("reservation_id", "tenant_id", "resource_id", "period")
		SELECT NEW."id", NEW."tenant_id", links."resource_id", daterange(
			NEW."check_in",
			CASE WHEN NEW."kind" = 'lodging' THEN NEW."check_out" + CASE WHEN links."holds_checkout_day" THEN 1 ELSE 0 END
				ELSE COALESCE(NEW."check_out", NEW."check_in") + 1 END,
			'[)')
		FROM (
			SELECT "resource_id", "holds_checkout_day" FROM "package_resources"
			WHERE "package_id" = NEW."package_id" AND "tenant_id" = NEW."tenant_id"
			UNION ALL
			SELECT NEW."package_id", false WHERE NOT EXISTS (
				SELECT 1 FROM "package_resources" WHERE "package_id" = NEW."package_id" AND "tenant_id" = NEW."tenant_id"
			)
		) AS links;
	END IF;
	RETURN NEW;
END $$;
