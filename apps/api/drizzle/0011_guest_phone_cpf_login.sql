ALTER TABLE "guest_accounts" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_accounts" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_accounts" ADD COLUMN "cpf_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "guest_accounts" ADD COLUMN "cpf_last_digits" varchar(3);--> statement-breakpoint
CREATE UNIQUE INDEX "guest_accounts_tenant_phone_cpf_unique" ON "guest_accounts" USING btree ("tenant_id","phone") WHERE "guest_accounts"."cpf_hash" IS NOT NULL;