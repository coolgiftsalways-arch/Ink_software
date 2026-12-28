CREATE TYPE "public"."message_kind" AS ENUM('request_received', 'artist_alert', 'quote_follow_up');--> statement-breakpoint
CREATE TYPE "public"."message_status" AS ENUM('scheduled', 'sending', 'sent', 'skipped', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "automation_settings" (
	"studio_id" uuid NOT NULL,
	"kind" "message_kind" NOT NULL,
	"enabled" boolean NOT NULL,
	CONSTRAINT "automation_settings_studio_id_kind_pk" PRIMARY KEY("studio_id","kind")
);
--> statement-breakpoint
CREATE TABLE "message_stops" (
	"phone" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"kind" "message_kind" NOT NULL,
	"once_key" text NOT NULL,
	"values" jsonb NOT NULL,
	"body" text NOT NULL,
	"status" "message_status" DEFAULT 'scheduled' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"send_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_studio_id_once_key_unique" UNIQUE("studio_id","once_key")
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"user_id" uuid,
	"amount_paise" integer NOT NULL,
	"offered_date" date,
	"offered_time" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quotes_amount_positive" CHECK ("quotes"."amount_paise" > 0)
);
--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "follow_up_on" date;--> statement-breakpoint
ALTER TABLE "automation_settings" ADD CONSTRAINT "automation_settings_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_studio_id_enquiry_id_enquiries_studio_id_id_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."enquiries"("studio_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_studio_id_enquiry_id_enquiries_studio_id_id_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."enquiries"("studio_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_studio_id_enquiry_id_index" ON "messages" USING btree ("studio_id","enquiry_id");--> statement-breakpoint
CREATE INDEX "messages_studio_id_created_at_index" ON "messages" USING btree ("studio_id","created_at");--> statement-breakpoint
CREATE INDEX "quotes_studio_id_enquiry_id_created_at_index" ON "quotes" USING btree ("studio_id","enquiry_id","created_at");