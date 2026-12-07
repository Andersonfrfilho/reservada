DROP TABLE "company_payment_connections" CASCADE;--> statement-breakpoint
-- Asaas left the project (Stripe is the only gateway): the cards saved there cannot pay at Stripe, and their sealed tokens go with them.
DELETE FROM "payment"."saved_cards" WHERE "provider" = 'asaas';
