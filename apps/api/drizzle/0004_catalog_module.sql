-- Menu and packages move to catalog-module (schema "catalog"; runs after its migrations, see runMigrations).
-- Same product ids, so reservations.package_id and advance_order_items.menu_item_id keep pointing at the same thing.
-- Photos leave the menu row for product_images (same id as the dish) and the product keeps the public URL.
CREATE TABLE "product_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"mime" varchar(40) NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO "catalog"."catalogs" ("company_id", "name")
SELECT DISTINCT t."id", c."name"
FROM "tenants" t
CROSS JOIN (VALUES ('Cardápio'), ('Pacotes')) AS c("name")
WHERE (EXISTS (SELECT 1 FROM "menu_items" m WHERE m."tenant_id" = t."id") OR EXISTS (SELECT 1 FROM "packages" p WHERE p."tenant_id" = t."id"))
  AND NOT EXISTS (SELECT 1 FROM "catalog"."catalogs" k WHERE k."company_id" = t."id" AND k."name" = c."name" AND k."deleted_at" IS NULL);--> statement-breakpoint
INSERT INTO "catalog"."sections" ("company_id", "catalog_id", "name")
SELECT DISTINCT m."tenant_id", k."id", m."category"
FROM "menu_items" m JOIN "catalog"."catalogs" k ON k."company_id" = m."tenant_id" AND k."name" = 'Cardápio' AND k."deleted_at" IS NULL
WHERE NOT EXISTS (SELECT 1 FROM "catalog"."sections" s WHERE s."company_id" = m."tenant_id" AND s."catalog_id" = k."id" AND s."name" = m."category");--> statement-breakpoint
INSERT INTO "catalog"."sections" ("company_id", "catalog_id", "name")
SELECT DISTINCT p."tenant_id", k."id", CASE p."category" WHEN 'event' THEN 'Eventos' ELSE 'Hospedagem' END
FROM "packages" p JOIN "catalog"."catalogs" k ON k."company_id" = p."tenant_id" AND k."name" = 'Pacotes' AND k."deleted_at" IS NULL
WHERE NOT EXISTS (SELECT 1 FROM "catalog"."sections" s WHERE s."company_id" = p."tenant_id" AND s."catalog_id" = k."id"
  AND s."name" = CASE p."category" WHEN 'event' THEN 'Eventos' ELSE 'Hospedagem' END);--> statement-breakpoint
INSERT INTO "product_images" ("id", "tenant_id", "mime", "bytes")
SELECT m."id", m."tenant_id", m."photo_mime", m."photo" FROM "menu_items" m WHERE m."photo" IS NOT NULL AND m."photo_mime" IS NOT NULL;--> statement-breakpoint
INSERT INTO "catalog"."products" ("id", "company_id", "catalog_id", "section_id", "name", "description", "price_in_cents", "image_url",
  "active", "sort_order", "availability", "availability_schedule", "created_at", "updated_at")
SELECT m."id", m."tenant_id", k."id", s."id", m."name", NULLIF(m."description", ''), m."price_cents",
  CASE WHEN m."photo" IS NOT NULL THEN '/v1/public/product-images/' || m."id" END,
  true, m."position", CASE WHEN m."is_available" THEN 'in stock' ELSE 'out of stock' END,
  CASE WHEN cardinality(m."weekdays") = 7 AND m."serve_from" IS NULL THEN NULL
    ELSE jsonb_strip_nulls(jsonb_build_object('weekdays', to_jsonb(m."weekdays"), 'from', m."serve_from", 'until', m."serve_until")) END,
  m."created_at", m."updated_at"
FROM "menu_items" m
JOIN "catalog"."catalogs" k ON k."company_id" = m."tenant_id" AND k."name" = 'Cardápio' AND k."deleted_at" IS NULL
JOIN "catalog"."sections" s ON s."catalog_id" = k."id" AND s."name" = m."category"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "catalog"."products" ("id", "company_id", "catalog_id", "section_id", "name", "price_in_cents", "active", "sort_order",
  "attributes", "created_at", "updated_at")
SELECT p."id", p."tenant_id", k."id", s."id", p."name", p."price_cents", NOT p."is_paused", p."position",
  jsonb_build_object('capacity', p."capacity", 'includes', p."includes", 'notes', p."notes", 'priceNote', p."price_note"),
  p."created_at", p."updated_at"
FROM "packages" p
JOIN "catalog"."catalogs" k ON k."company_id" = p."tenant_id" AND k."name" = 'Pacotes' AND k."deleted_at" IS NULL
JOIN "catalog"."sections" s ON s."catalog_id" = k."id" AND s."name" = CASE p."category" WHEN 'event' THEN 'Eventos' ELSE 'Hospedagem' END
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "advance_order_items" DROP CONSTRAINT "advance_order_items_menu_item_id_menu_items_id_fk";--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_package_id_packages_id_fk";--> statement-breakpoint
DROP TABLE "menu_items" CASCADE;--> statement-breakpoint
DROP TABLE "packages" CASCADE;
