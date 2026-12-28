CREATE TABLE "calendar_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"day" date NOT NULL,
	"time" text DEFAULT '' NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_notes" ADD CONSTRAINT "calendar_notes_studio_id_studios_id_fk" FOREIGN KEY ("studio_id") REFERENCES "public"."studios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_notes_studio_id_day_index" ON "calendar_notes" USING btree ("studio_id","day");--> statement-breakpoint
ALTER TABLE calendar_notes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON calendar_notes TO ink_app;--> statement-breakpoint
GRANT UPDATE (day, time, text) ON calendar_notes TO ink_app;--> statement-breakpoint
CREATE POLICY own_studio ON calendar_notes FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));
