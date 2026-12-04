-- Spec 007: which portal a Beds24 booking came from (Integrações page). Additive; existing rows stay null.
--
-- ROLLBACK:
--   ALTER TABLE "reservations" DROP COLUMN "external_channel";
--   Then delete the journal entry and snapshot of this migration.
ALTER TABLE "reservations" ADD COLUMN "external_channel" varchar(30);