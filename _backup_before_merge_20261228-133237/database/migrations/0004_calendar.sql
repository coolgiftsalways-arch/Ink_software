ALTER TYPE "public"."message_kind" ADD VALUE 'booking_confirmed';--> statement-breakpoint
ALTER TYPE "public"."message_kind" ADD VALUE 'booking_reminder';--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_studio_id_enquiry_id_unique" UNIQUE("studio_id","enquiry_id"),
	CONSTRAINT "appointments_end_after_start" CHECK ("appointments"."ends_at" > "appointments"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_studio_id_enquiry_id_enquiries_studio_id_id_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."enquiries"("studio_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_studio_id_starts_at_index" ON "appointments" USING btree ("studio_id","starts_at");