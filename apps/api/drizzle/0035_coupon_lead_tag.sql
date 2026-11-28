-- The customer tag moves from the old campaign row to the module's per-campaign `lead_tag`. A campaign that had none keeps the default tag it always applied.
UPDATE "coupons"."campaigns" m
SET "lead_tag" = COALESCE(c."lead_tag", 'cupom-inauguracao')
FROM "coupon_campaigns" c
WHERE c."id" = m."id" AND m."lead_tag" IS NULL;
