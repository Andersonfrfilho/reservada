CREATE TABLE "bookable_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"key" varchar(80) NOT NULL,
	"name" varchar(160) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "package_resources" (
	"tenant_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"holds_checkout_day" boolean DEFAULT false NOT NULL,
	CONSTRAINT "package_resources_package_id_resource_id_pk" PRIMARY KEY("package_id","resource_id")
);
--> statement-breakpoint
CREATE TABLE "reservation_resource_claims" (
	"reservation_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"period" daterange NOT NULL,
	CONSTRAINT "reservation_resource_claims_reservation_id_resource_id_pk" PRIMARY KEY("reservation_id","resource_id")
);
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "price_option_key" varchar(40);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "price_option_label" varchar(60);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "estimated_price_cents" integer;--> statement-breakpoint
ALTER TABLE "bookable_resources" ADD CONSTRAINT "bookable_resources_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_resources" ADD CONSTRAINT "package_resources_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "package_resources" ADD CONSTRAINT "package_resources_resource_id_bookable_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."bookable_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_resource_claims" ADD CONSTRAINT "reservation_resource_claims_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_resource_claims" ADD CONSTRAINT "reservation_resource_claims_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookable_resources_tenant_key_unique" ON "bookable_resources" USING btree ("tenant_id","key");--> statement-breakpoint
CREATE INDEX "package_resources_tenant_idx" ON "package_resources" USING btree ("tenant_id");--> statement-breakpoint
-- Spaces shared by packages (spec 006): two confirmed reservations never hold the same space on the same day.
ALTER TABLE "reservation_resource_claims" ADD CONSTRAINT "reservation_resource_claims_no_overlap" EXCLUDE USING gist (
	"tenant_id" WITH =,
	"resource_id" WITH =,
	"period" WITH &&
);--> statement-breakpoint
-- Rewrites the days a reservation holds: confirmed stays [in, out) (+1 day when the package holds the departure day),
-- events [start, end + 1). A package without linked spaces holds only itself (its id), as before.
CREATE OR REPLACE FUNCTION "reservation_resource_claims_sync"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	DELETE FROM "reservation_resource_claims" WHERE "reservation_id" = NEW."id";
	IF NEW."status" = 'confirmed' AND NEW."package_id" IS NOT NULL AND NEW."kind" IN ('lodging', 'event') AND (NEW."kind" <> 'lodging' OR NEW."check_out" IS NOT NULL) THEN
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
END $$;--> statement-breakpoint
CREATE TRIGGER "reservations_resource_claims" AFTER INSERT OR UPDATE OF "status", "package_id", "kind", "check_in", "check_out" ON "reservations"
	FOR EACH ROW EXECUTE FUNCTION "reservation_resource_claims_sync"();--> statement-breakpoint
-- Backfill: the confirmed reservations already held their package (reservations_no_overlap), so this cannot conflict.
UPDATE "reservations" SET "status" = "status" WHERE "status" = 'confirmed' AND "package_id" IS NOT NULL;