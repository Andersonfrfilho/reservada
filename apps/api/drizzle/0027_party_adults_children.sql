ALTER TABLE "reservations" ADD COLUMN "adults" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "children" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "children_ages" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "reservations" SET "adults" = "guests";--> statement-breakpoint
UPDATE "reservations" r SET "children" = c.total, "adults" = GREATEST(r."guests" - c.total, 1), "guests" = GREATEST(r."guests" - c.total, 1) + c.total, "children_ages" = c.ages
FROM (SELECT "reservation_id", count(*)::int AS total, jsonb_agg(COALESCE("child_age", 0) ORDER BY "position") AS ages FROM "reservation_companions" WHERE "age_group" = 'child' GROUP BY "reservation_id") c
WHERE c."reservation_id" = r."id";--> statement-breakpoint
UPDATE "reservation_companions" rc SET "position" = s.new_position
FROM (SELECT x."id", CASE WHEN x."age_group" = 'adult' THEN row_number() OVER (PARTITION BY x."reservation_id", x."age_group" ORDER BY x."position") - 1
  ELSE 1000 + row_number() OVER (PARTITION BY x."reservation_id", x."age_group" ORDER BY x."position") - 1 END AS new_position
  FROM "reservation_companions" x) s
WHERE s."id" = rc."id";--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_party_check" CHECK ("reservations"."adults" >= 1 AND "reservations"."children" >= 0 AND "reservations"."guests" = "reservations"."adults" + "reservations"."children");
