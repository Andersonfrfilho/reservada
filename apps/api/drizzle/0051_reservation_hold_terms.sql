-- Spec 007 (T1.6): the terms quoted when a hold is placed (total, deposit, balance, balance due date, chosen payment method).
--
-- ROLLBACK:
--   ALTER TABLE "reservations" DROP CONSTRAINT "reservations_payment_terms_check", DROP CONSTRAINT "reservations_payment_method_check";
--   ALTER TABLE "reservations" DROP COLUMN "payment_total_cents", DROP COLUMN "deposit_cents", DROP COLUMN "balance_cents", DROP COLUMN "balance_due_on", DROP COLUMN "payment_method";
--   Then delete the journal entry and snapshot of 0051.
ALTER TABLE "reservations" ADD COLUMN "payment_total_cents" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "deposit_cents" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "balance_cents" integer;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "balance_due_on" date;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "payment_method" varchar(10);--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_payment_method_check" CHECK ("reservations"."payment_method" IS NULL OR "reservations"."payment_method" IN ('pix', 'card', 'boleto'));--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_payment_terms_check" CHECK ("reservations"."payment_total_cents" IS NULL OR ("reservations"."deposit_cents" IS NOT NULL AND "reservations"."balance_cents" IS NOT NULL AND "reservations"."deposit_cents" >= 0 AND "reservations"."balance_cents" >= 0 AND "reservations"."deposit_cents" + "reservations"."balance_cents" = "reservations"."payment_total_cents"));