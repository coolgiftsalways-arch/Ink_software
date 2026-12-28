ALTER TABLE portfolios ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE photo_files ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON portfolios TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON photos TO ink_app;--> statement-breakpoint
GRANT UPDATE (title, style, position) ON photos TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON photo_files TO ink_app;--> statement-breakpoint
CREATE POLICY own_studio ON portfolios FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON photos FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON photo_files FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint

-- Photos are already compressed. Trying again only costs time.
ALTER TABLE photo_files ALTER COLUMN data SET STORAGE EXTERNAL;--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON portfolios, photos, photo_files FROM %I', api_role);
  END LOOP;
END $$;
