CREATE TABLE "room_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"author" text NOT NULL,
	"kind" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "room_posts" (
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"author" text NOT NULL,
	"kind" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"photo_id" uuid,
	"design" jsonb,
	"about" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "room_posts_studio_id_enquiry_id_number_pk" PRIMARY KEY("studio_id","enquiry_id","number")
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"posts" integer DEFAULT 0 NOT NULL,
	"artist_read" integer DEFAULT 0 NOT NULL,
	"client_read" integer DEFAULT 0 NOT NULL,
	"wrong_tries" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rooms_studio_id_enquiry_id_pk" PRIMARY KEY("studio_id","enquiry_id")
);
--> statement-breakpoint
ALTER TABLE "room_photos" ADD CONSTRAINT "room_photos_studio_id_enquiry_id_rooms_studio_id_enquiry_id_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."rooms"("studio_id","enquiry_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_posts" ADD CONSTRAINT "room_posts_studio_id_enquiry_id_rooms_studio_id_enquiry_id_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."rooms"("studio_id","enquiry_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_studio_id_enquiry_id_enquiries_studio_id_id_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."enquiries"("studio_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "room_photos_studio_id_enquiry_id_index" ON "room_photos" USING btree ("studio_id","enquiry_id");