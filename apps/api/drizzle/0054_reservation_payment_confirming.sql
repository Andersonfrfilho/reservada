-- Spec 007 (T3.x, owner decision 2026-12-03): `payment_confirming` = payment approved (Asaas PAYMENT_CONFIRMED) but not settled yet.
-- It occupies the dates exactly like `awaiting_payment` and `confirmed`: the exclusion constraint and the claims trigger now cover all three.
--
-- ROLLBACK (run in this order; the status has no meaning before this migration):
--   UPDATE "reservations" SET "status" = 'confirmed' WHERE "status" = 'payment_confirming';
--   (`confirmed`, not `awaiting_payment`: the payment was approved and the dates are held, and an `awaiting_payment` row would carry a stale "hold_expires_at" and be expired by the old job.
--   Note for the team: that money had not cleared yet, so conferir no Asaas as cobranças dessas reservas depois de voltar.)
--   ALTER TABLE "reservations" DROP CONSTRAINT "reservations_status_check";
--   ALTER TABLE "reservations" ADD CONSTRAINT "reservations_status_check" CHECK ("status" IN ('pending', 'awaiting_payment', 'confirmed', 'expired', 'refused', 'cancelled'));
--   Then recreate "reservations_no_overlap" and "reservation_resource_claims_sync" from drizzle/0049_reservation_holds.sql (status IN ('awaiting_payment', 'confirmed'))
--   and delete the journal entry and snapshot of 0054.
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_status_check";--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_status_check" CHECK ("reservations"."status" IN ('pending', 'awaiting_payment', 'payment_confirming', 'confirmed', 'expired', 'refused', 'cancelled'));--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_no_overlap";--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_overlap" EXCLUDE USING gist (
	"tenant_id" WITH =,
	"package_id" WITH =,
	(daterange("check_in", CASE WHEN "kind" = 'lodging' THEN "check_out" ELSE COALESCE("check_out", "check_in") + 1 END, '[)')) WITH &&
) WHERE ("status" IN ('awaiting_payment', 'payment_confirming', 'confirmed') AND "package_id" IS NOT NULL AND ("kind" <> 'lodging' OR "check_out" IS NOT NULL));--> statement-breakpoint
-- Same body as 0049; only the status test changes.
CREATE OR REPLACE FUNCTION "reservation_resource_claims_sync"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	DELETE FROM "reservation_resource_claims" WHERE "reservation_id" = NEW."id";
	IF NEW."status" IN ('awaiting_payment', 'payment_confirming', 'confirmed') AND NEW."package_id" IS NOT NULL AND NEW."kind" IN ('lodging', 'event') AND (NEW."kind" <> 'lodging' OR NEW."check_out" IS NOT NULL) THEN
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
