CREATE TABLE "guest_account_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"guest_id" uuid NOT NULL,
	"kind" varchar(32) NOT NULL,
	"secret_hash" varchar(64) NOT NULL,
	"target" varchar(320) NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guest_accounts" ADD COLUMN "phone_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "guest_account_challenges" ADD CONSTRAINT "guest_account_challenges_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_account_challenges" ADD CONSTRAINT "guest_account_challenges_guest_id_guest_accounts_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guest_account_challenges_guest_kind_idx" ON "guest_account_challenges" USING btree ("guest_id","kind");--> statement-breakpoint
CREATE INDEX "guest_account_challenges_secret_idx" ON "guest_account_challenges" USING btree ("kind","secret_hash");