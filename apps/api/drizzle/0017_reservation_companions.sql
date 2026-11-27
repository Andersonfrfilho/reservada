CREATE TABLE "reservation_companions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"age_group" varchar(10) NOT NULL,
	"child_age" integer,
	"dietary_notes" varchar(200) DEFAULT '' NOT NULL,
	"notes" varchar(300) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservation_companions_age_group_check" CHECK ("reservation_companions"."age_group" IN ('adult', 'child')),
	CONSTRAINT "reservation_companions_child_age_check" CHECK ("reservation_companions"."child_age" IS NULL OR ("reservation_companions"."age_group" = 'child' AND "reservation_companions"."child_age" BETWEEN 0 AND 17))
);
--> statement-breakpoint
ALTER TABLE "reservation_companions" ADD CONSTRAINT "reservation_companions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_companions" ADD CONSTRAINT "reservation_companions_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reservation_companions_reservation_idx" ON "reservation_companions" USING btree ("reservation_id","position");