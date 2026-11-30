ALTER TABLE "product_images" ALTER COLUMN "bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_media_objects" ALTER COLUMN "bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product_images" ADD COLUMN "object_key" varchar(200);--> statement-breakpoint
ALTER TABLE "product_images" ADD COLUMN "size_bytes" integer;--> statement-breakpoint
ALTER TABLE "product_images" ADD COLUMN "sha256" varchar(64);--> statement-breakpoint
ALTER TABLE "whatsapp_media_objects" ADD COLUMN "object_key" varchar(200);--> statement-breakpoint
ALTER TABLE "whatsapp_media_objects" ADD COLUMN "sha256" varchar(64);