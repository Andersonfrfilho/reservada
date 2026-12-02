CREATE TABLE "blocked_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"label" varchar(80) NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"mode" varchar(10) NOT NULL,
	"package_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rule" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocked_dates_range_check" CHECK ("blocked_dates"."ends_on" >= "blocked_dates"."starts_on"),
	CONSTRAINT "blocked_dates_mode_check" CHECK ("blocked_dates"."mode" IN ('closed', 'special'))
);
--> statement-breakpoint
CREATE TABLE "booking_seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"package_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"start_weekdays" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"end_weekday" smallint,
	"nights" smallint,
	"min_nights" smallint,
	"pricing" jsonb,
	"notice" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_seasons_range_check" CHECK ("booking_seasons"."ends_on" >= "booking_seasons"."starts_on"),
	CONSTRAINT "booking_seasons_length_check" CHECK ("booking_seasons"."end_weekday" IS NULL OR "booking_seasons"."nights" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "staff_days_off" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"label" varchar(80) NOT NULL,
	"weekdays" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"blocks" varchar(10) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_days_off_blocks_check" CHECK ("staff_days_off"."blocks" IN ('arrival', 'departure', 'both'))
);
--> statement-breakpoint
ALTER TABLE "blocked_dates" ADD CONSTRAINT "blocked_dates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_seasons" ADD CONSTRAINT "booking_seasons_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_days_off" ADD CONSTRAINT "staff_days_off_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blocked_dates_tenant_idx" ON "blocked_dates" USING btree ("tenant_id","starts_on");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_seasons_tenant_name_unique" ON "booking_seasons" USING btree ("tenant_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_days_off_tenant_label_unique" ON "staff_days_off" USING btree ("tenant_id","label");