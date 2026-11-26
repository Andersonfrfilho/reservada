CREATE TABLE "company_certificates" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"sealed_pfx" text NOT NULL,
	"sealed_password" text NOT NULL,
	"subject_name" varchar(300) NOT NULL,
	"subject_tax_id" varchar(14),
	"issuer_name" varchar(300) NOT NULL,
	"serial_number" varchar(80) NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone NOT NULL,
	"last_notified_milestone" smallint,
	"uploaded_by" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_profiles" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"legal_name" varchar(160) DEFAULT '' NOT NULL,
	"tax_id" varchar(14) DEFAULT '' NOT NULL,
	"municipal_registration" varchar(30) DEFAULT '' NOT NULL,
	"state_registration" varchar(30) DEFAULT '' NOT NULL,
	"email" varchar(160) DEFAULT '' NOT NULL,
	"phone" varchar(20) DEFAULT '' NOT NULL,
	"postal_code" varchar(8) DEFAULT '' NOT NULL,
	"street" varchar(160) DEFAULT '' NOT NULL,
	"street_number" varchar(20) DEFAULT '' NOT NULL,
	"complement" varchar(80) DEFAULT '' NOT NULL,
	"district" varchar(80) DEFAULT '' NOT NULL,
	"city" varchar(80) DEFAULT '' NOT NULL,
	"state" varchar(2) DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "company_certificates" ADD CONSTRAINT "company_certificates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_profiles" ADD CONSTRAINT "company_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;