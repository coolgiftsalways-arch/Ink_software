ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE room_posts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE room_photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT ON rooms TO ink_app;--> statement-breakpoint
GRANT UPDATE (posts, artist_read, client_read, wrong_tries) ON rooms TO ink_app;--> statement-breakpoint
-- What was agreed can't be rewritten or deleted.
GRANT SELECT, INSERT ON room_posts TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON room_photos TO ink_app;--> statement-breakpoint
CREATE POLICY own_studio ON rooms FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON room_posts FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON room_photos FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint

-- Photos are already compressed. Trying again only costs time.
ALTER TABLE room_photos ALTER COLUMN data SET STORAGE EXTERNAL;--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON rooms, room_posts, room_photos FROM %I', api_role);
  END LOOP;
END $$;
