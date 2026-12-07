CREATE TABLE "security_deposit_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"guest_account_id" uuid,
	"guest_name" varchar(120) NOT NULL,
	"guest_email" varchar(200),
	"guest_phone" varchar(20) NOT NULL,
	"guest_document_last_digits" varchar(3),
	"channel" varchar(20) NOT NULL,
	"term_version" varchar(64) NOT NULL,
	"term_sha256" varchar(64) NOT NULL,
	"term_object_key" varchar(300) NOT NULL,
	"amount_cents" integer NOT NULL,
	"ip" varchar(64),
	"user_agent" varchar(300),
	"message_id" varchar(120),
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "security_deposit_cents" integer;--> statement-breakpoint
ALTER TABLE "security_deposit_acceptances" ADD CONSTRAINT "security_deposit_acceptances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_deposit_acceptances" ADD CONSTRAINT "security_deposit_acceptances_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_deposit_acceptances" ADD CONSTRAINT "security_deposit_acceptances_guest_account_id_guest_accounts_id_fk" FOREIGN KEY ("guest_account_id") REFERENCES "public"."guest_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "security_deposit_acceptances_reservation_unique" ON "security_deposit_acceptances" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "security_deposit_acceptances_tenant_idx" ON "security_deposit_acceptances" USING btree ("tenant_id");