CREATE TABLE "autopays" (
	"subscription_id" text PRIMARY KEY NOT NULL,
	"studio_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"razorpay_plan_id" text NOT NULL,
	"plan" text NOT NULL,
	"amount_paise" integer NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"next_charge_at" timestamp with time zone,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_reminders" (
	"studio_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_reminders_studio_id_kind_until_pk" PRIMARY KEY("studio_id","kind","until")
);
--> statement-breakpoint
CREATE TABLE "unlisted_studios" (
	"studio_id" uuid PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "plan" text DEFAULT 'month' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "receipt_no" integer;--> statement-breakpoint
ALTER TABLE "autopays" ADD CONSTRAINT "autopays_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_reminders" ADD CONSTRAINT "plan_reminders_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unlisted_studios" ADD CONSTRAINT "unlisted_studios_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "autopays_studio_id_index" ON "autopays" USING btree ("studio_id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_receipt_no_unique" UNIQUE("receipt_no");