ALTER TABLE "advance_orders" ADD COLUMN "guest_email" varchar(200);--> statement-breakpoint
ALTER TABLE "advance_orders" ADD COLUMN "locale" varchar(10) DEFAULT 'pt-BR' NOT NULL;--> statement-breakpoint
ALTER TABLE "reservation_claim_tokens" ADD COLUMN "channel" varchar(20) DEFAULT 'whatsapp' NOT NULL;--> statement-breakpoint
ALTER TABLE "reservation_claim_tokens" ADD CONSTRAINT "reservation_claim_tokens_channel_check" CHECK ("reservation_claim_tokens"."channel" IN ('whatsapp', 'email'));