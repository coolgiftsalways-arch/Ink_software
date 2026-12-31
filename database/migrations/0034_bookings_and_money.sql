-- The advance, sittings, last day and terms of a quote. All optional.
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS details jsonb;--> statement-breakpoint
GRANT UPDATE (details) ON quotes TO ink_app;--> statement-breakpoint
-- Which private link of a room works. A new number switches the old link off.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS link_no integer NOT NULL DEFAULT 0;--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS link_made_at timestamp with time zone;--> statement-breakpoint
GRANT UPDATE (link_no, link_made_at) ON rooms TO ink_app;--> statement-breakpoint
-- Bookings that did not happen, and why. Rows are never changed.
CREATE TABLE "booking_ends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"studio_id" uuid NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"starts_at" timestamp with time zone,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_ends_kind" CHECK ("booking_ends"."kind" IN ('client_cancelled', 'artist_cancelled', 'no_show'))
);
--> statement-breakpoint
ALTER TABLE "booking_ends" ADD CONSTRAINT "booking_ends_enquiry_fk" FOREIGN KEY ("studio_id","enquiry_id") REFERENCES "public"."enquiries"("studio_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_ends_studio_id_enquiry_id_index" ON "booking_ends" USING btree ("studio_id","enquiry_id");--> statement-breakpoint
ALTER TABLE booking_ends ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY own_studio ON booking_ends FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON booking_ends FROM %I', api_role);
  END LOOP;
END $$;
--> statement-breakpoint
GRANT SELECT, INSERT ON booking_ends TO ink_app;
