CREATE TYPE "public"."photo_kind" AS ENUM('work', 'profile');--> statement-breakpoint
CREATE TABLE "photo_files" (
	"studio_id" uuid NOT NULL,
	"photo_id" uuid NOT NULL,
	"size" text NOT NULL,
	"data" "bytea" NOT NULL,
	CONSTRAINT "photo_files_photo_id_size_pk" PRIMARY KEY("photo_id","size")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"kind" "photo_kind" NOT NULL,
	"title" text NOT NULL,
	"style" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photos_studio_id_id_unique" UNIQUE("studio_id","id")
);
--> statement-breakpoint
CREATE TABLE "portfolios" (
	"studio_id" uuid PRIMARY KEY NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"started_year" integer,
	"styles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"starting_price_paise" integer,
	"instagram" text DEFAULT '' NOT NULL,
	"hours" text DEFAULT '' NOT NULL,
	"show_address" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "enquiries" ADD COLUMN "photo_id" uuid;--> statement-breakpoint
ALTER TABLE "photo_files" ADD CONSTRAINT "photo_files_studio_id_photo_id_photos_studio_id_id_fk" FOREIGN KEY ("studio_id","photo_id") REFERENCES "public"."photos"("studio_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_studio_id_kind_position_index" ON "photos" USING btree ("studio_id","kind","position");