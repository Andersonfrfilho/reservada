CREATE TABLE "cancellation_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"reservation_id" uuid NOT NULL,
	"guest_account_id" uuid,
	"status" varchar(12) DEFAULT 'requested' NOT NULL,
	"days_before_check_in" integer NOT NULL,
	"paid_cents" integer NOT NULL,
	"suggested_percent" integer NOT NULL,
	"suggested_refund_cents" integer NOT NULL,
	"approved_refund_cents" integer,
	"guest_reason" varchar(300),
	"decision_note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guest_accounts" ADD COLUMN "cancel_block_released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cancellation_requests" ADD CONSTRAINT "cancellation_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cancellation_requests" ADD CONSTRAINT "cancellation_requests_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cancellation_requests" ADD CONSTRAINT "cancellation_requests_guest_account_id_guest_accounts_id_fk" FOREIGN KEY ("guest_account_id") REFERENCES "public"."guest_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cancellation_requests_tenant_status_idx" ON "cancellation_requests" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "cancellation_requests_guest_idx" ON "cancellation_requests" USING btree ("guest_account_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cancellation_requests_open_unique" ON "cancellation_requests" USING btree ("reservation_id") WHERE "cancellation_requests"."status" = 'requested';