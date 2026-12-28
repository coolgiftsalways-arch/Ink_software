ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON appointments TO ink_app;--> statement-breakpoint
GRANT UPDATE (address) ON studios TO ink_app;--> statement-breakpoint
CREATE POLICY own_studio ON appointments FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON appointments FROM %I', api_role);
  END LOOP;
END $$;
