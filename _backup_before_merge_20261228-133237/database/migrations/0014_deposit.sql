ALTER TABLE "room_posts" ADD COLUMN "amount_paise" integer;--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "upi_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "deposit_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
GRANT UPDATE (upi_id, deposit_paise) ON studios TO ink_app;
