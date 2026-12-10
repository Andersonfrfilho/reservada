CREATE TABLE "guest_billing_profiles" (
	"guest_account_id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"sealed_cpf" text,
	"cpf_last_digits" varchar(3),
	"sealed_address" text,
	"consent_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guest_billing_profiles" ADD CONSTRAINT "guest_billing_profiles_guest_account_id_guest_accounts_id_fk" FOREIGN KEY ("guest_account_id") REFERENCES "public"."guest_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_billing_profiles" ADD CONSTRAINT "guest_billing_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;