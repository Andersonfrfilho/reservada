-- Spec 007 (T4.2-T4.4): the company's channel manager (Beds24) account, the package <-> room links, and the signals that make a change reach the portals.
-- Additive; no row in channel_connections = the company does not sell on portals and the triggers write nothing.
--
-- ROLLBACK:
--   DROP TRIGGER channel_push_signal ON reservations, blocked_dates, booking_seasons, staff_days_off, package_resources, tenant_holidays, channel_room_links (one DROP per table);
--   DROP FUNCTION channel_push_signal(); DROP TABLE channel_push_signals, channel_room_links, channel_connections;
--   Then delete the journal entry and snapshot of 0056.
CREATE TABLE "channel_connections" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"provider" varchar(30) NOT NULL,
	"property_id" integer NOT NULL,
	"sealed_refresh_token" text NOT NULL,
	"sealed_webhook_secret" text NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"last_push_at" timestamp with time zone,
	"last_pull_at" timestamp with time zone,
	"last_error" text,
	"last_error_at" timestamp with time zone,
	"last_push_summary" jsonb,
	"next_pull_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_full_push_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channel_push_signals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channel_room_links" (
	"tenant_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"external_room_id" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_room_links_tenant_id_package_id_pk" PRIMARY KEY("tenant_id","package_id")
);
--> statement-breakpoint
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_room_links" ADD CONSTRAINT "channel_room_links_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "channel_push_signals_tenant_idx" ON "channel_push_signals" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_room_links_room_unique" ON "channel_room_links" USING btree ("tenant_id","external_room_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "channel_push_signal"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	target uuid;
BEGIN
	IF TG_OP = 'DELETE' THEN target := OLD.tenant_id; ELSE target := NEW.tenant_id; END IF;
	INSERT INTO channel_push_signals (tenant_id)
	SELECT target
	WHERE EXISTS (SELECT 1 FROM channel_connections WHERE tenant_id = target)
		AND NOT EXISTS (SELECT 1 FROM channel_push_signals WHERE tenant_id = target);
	RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OF "status", "package_id", "kind", "check_in", "check_out" OR DELETE ON "reservations"
	FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OR DELETE ON "blocked_dates" FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OR DELETE ON "booking_seasons" FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OR DELETE ON "staff_days_off" FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OR DELETE ON "package_resources" FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OR DELETE ON "tenant_holidays" FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();--> statement-breakpoint
CREATE TRIGGER "channel_push_signal" AFTER INSERT OR UPDATE OR DELETE ON "channel_room_links" FOR EACH ROW EXECUTE FUNCTION "channel_push_signal"();
