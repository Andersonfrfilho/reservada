-- Spec 007 (T7.1): which guest account a guest-area chat belongs to. Additive.
--
-- ROLLBACK:
--   DROP TABLE "site_chat_visitors";
--   Then delete the journal entry and snapshot of this migration.
CREATE TABLE "site_chat_visitors" (
	"tenant_id" uuid NOT NULL,
	"whatsapp_number" varchar(20) NOT NULL,
	"guest_account_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_chat_visitors_tenant_id_whatsapp_number_pk" PRIMARY KEY("tenant_id","whatsapp_number")
);
--> statement-breakpoint
ALTER TABLE "site_chat_visitors" ADD CONSTRAINT "site_chat_visitors_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_chat_visitors" ADD CONSTRAINT "site_chat_visitors_guest_account_id_guest_accounts_id_fk" FOREIGN KEY ("guest_account_id") REFERENCES "public"."guest_accounts"("id") ON DELETE cascade ON UPDATE no action;