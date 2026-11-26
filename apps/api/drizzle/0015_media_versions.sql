CREATE TABLE "media_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"is_original" boolean DEFAULT false NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"alt_text" varchar(300) DEFAULT '' NOT NULL,
	"focal_x" real DEFAULT 0.5 NOT NULL,
	"focal_y" real DEFAULT 0.5 NOT NULL,
	"edit" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_versions" ADD CONSTRAINT "media_versions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_versions" ADD CONSTRAINT "media_versions_media_id_product_images_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."product_images"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_versions_asset_number_idx" ON "media_versions" USING btree ("tenant_id","asset_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "media_versions_current_idx" ON "media_versions" USING btree ("tenant_id","asset_id") WHERE "media_versions"."is_current";--> statement-breakpoint
CREATE INDEX "media_versions_media_idx" ON "media_versions" USING btree ("media_id");