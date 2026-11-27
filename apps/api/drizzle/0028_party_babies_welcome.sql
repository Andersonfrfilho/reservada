ALTER TABLE "reservation_companions" ADD COLUMN "gender" varchar(10);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "children_months" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "cribs_needed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "booker_gender" varchar(10);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "occasion_kind" varchar(20);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "occasion_note" varchar(120);--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "occasion_date" date;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "loves_note" varchar(200);--> statement-breakpoint
UPDATE "reservations" SET "children_months" = (SELECT COALESCE(jsonb_agg('null'::jsonb), '[]'::jsonb) FROM jsonb_array_elements("children_ages"));--> statement-breakpoint
ALTER TABLE "reservation_companions" ADD CONSTRAINT "reservation_companions_gender_check" CHECK ("reservation_companions"."gender" IS NULL OR "reservation_companions"."gender" IN ('female', 'male', 'other'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_cribs_check" CHECK ("reservations"."cribs_needed" >= 0 AND "reservations"."cribs_needed" <= "reservations"."children");--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_gender_check" CHECK ("reservations"."booker_gender" IS NULL OR "reservations"."booker_gender" IN ('female', 'male', 'other'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_occasion_kind_check" CHECK ("reservations"."occasion_kind" IS NULL OR "reservations"."occasion_kind" IN ('birthday', 'honeymoon', 'celebration', 'other'));
