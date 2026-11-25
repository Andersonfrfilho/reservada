-- Robot texts become notification-module templates (schema "notification"; runs after its migrations, see runMigrations).
-- Copying every row is harmless: an unchanged body is not "customised" to the editor.
-- menu_button, invalid_date, past_date and unsupported_message stay code defaults (the flow runner has no per-tenant text for them).
INSERT INTO "notification"."templates" ("company_id", "key", "channel", "locale", "version", "body", "active")
SELECT b."tenant_id", 'bot.' || b."key", 'whatsapp', 'pt-BR', 1, b."body", true
FROM "bot_texts" b
WHERE b."key" NOT IN ('menu_button', 'invalid_date', 'past_date', 'unsupported_message')
  AND NOT EXISTS (
    SELECT 1 FROM "notification"."templates" t
    WHERE t."company_id" = b."tenant_id" AND t."key" = 'bot.' || b."key" AND t."channel" = 'whatsapp' AND t."locale" = 'pt-BR'
  );--> statement-breakpoint
DROP TABLE "bot_texts" CASCADE;
