-- The coupon campaign and its contacts move to the coupon-module (schema "coupons"). Same ids, codes, validity, discount, flags,
-- consent time and customer links; the module window is [starts_at, ends_at), so the inclusive local days become instants in the
-- company time zone. Runs after the coupon-module migrations (see runMigrations). The old tables stay as they were (no DROP).
INSERT INTO "coupons"."campaigns" ("id", "company_id", "name", "title", "text", "terms", "is_active", "starts_at", "ends_at",
  "discount_kind", "discount_value", "code_mode", "fixed_code", "is_automatic", "lead_capture", "created_at", "updated_at")
SELECT c."id", c."tenant_id", COALESCE(NULLIF(c."title", ''), 'Campanha de cupom'), c."title", c."text", c."terms", c."is_active",
  (c."valid_from"::timestamp AT TIME ZONE t."timezone"),
  ((c."valid_to" + 1)::timestamp AT TIME ZONE t."timezone"),
  'percent', c."discount_percent", 'fixed', c."coupon_code", c."is_automatic",
  jsonb_build_object('enabled', NOT c."is_automatic", 'fields', jsonb_build_object('name', 'optional', 'phone', 'required', 'email', 'required'),
    'consentText', 'Aceito o uso dos meus dados para receber o cupom e novidades da empresa, conforme a política de privacidade.'),
  c."updated_at", c."updated_at"
FROM "coupon_campaigns" c
INNER JOIN "tenants" t ON t."id" = c."tenant_id"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "coupons"."coupons" ("company_id", "campaign_id", "code", "status")
SELECT c."tenant_id", c."id", c."coupon_code", 'active'
FROM "coupon_campaigns" c
ON CONFLICT ("company_id", "code") DO NOTHING;--> statement-breakpoint
INSERT INTO "coupons"."leads" ("id", "company_id", "campaign_id", "name", "phone", "email", "customer_ref", "coupon_code",
  "consent_text", "consented_at", "created_at")
SELECT l."id", l."tenant_id", l."campaign_id", l."name", l."phone", l."email_key", l."customer_id"::text, l."coupon_code",
  'Aceito o uso dos meus dados para receber o cupom e novidades da empresa, conforme a política de privacidade.',
  l."consented_at", l."created_at"
FROM "campaign_leads" l
WHERE EXISTS (SELECT 1 FROM "coupons"."campaigns" m WHERE m."id" = l."campaign_id")
ON CONFLICT DO NOTHING;
