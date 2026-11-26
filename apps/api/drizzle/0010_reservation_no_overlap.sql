CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
-- Two confirmed reservations of the same unit never share a night (lodging: [check_in, check_out)) or a day (event: check_in..check_out, one day without departure).
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_overlap" EXCLUDE USING gist (
	"tenant_id" WITH =,
	"package_id" WITH =,
	(daterange("check_in", CASE WHEN "kind" = 'lodging' THEN "check_out" ELSE COALESCE("check_out", "check_in") + 1 END, '[)')) WITH &&
) WHERE ("status" = 'confirmed' AND "package_id" IS NOT NULL AND ("kind" <> 'lodging' OR "check_out" IS NOT NULL));
