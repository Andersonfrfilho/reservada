-- Panel team moves to user-module (schema "user", audience 'staff', company = tenant). Same ids and Bun.password hashes,
-- so audit rows, taken-over conversations and reservations keep pointing at the same person. Runs after the
-- user-module migrations (see runMigrations).
INSERT INTO "user"."users" ("id", "company_id", "email", "name", "password_hash", "role", "provider_id", "is_active", "audience",
  "failed_login_attempts", "locked_until", "last_seen_at", "created_at", "updated_at")
SELECT "id", "tenant_id"::text, lower("email"), "name", "password_hash", "role", 'local', "status" = 'active', 'staff',
  "failed_logins", "locked_until", "last_login_at", "created_at", "updated_at"
FROM "staff_users"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_created_by_staff_id_staff_users_id_fk";--> statement-breakpoint
DROP TABLE "staff_sessions" CASCADE;--> statement-breakpoint
DROP TABLE "staff_users" CASCADE;
