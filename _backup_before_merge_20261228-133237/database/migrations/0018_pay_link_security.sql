ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE payment_claims ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE site_settings ADD CONSTRAINT one_row CHECK (id = 1);--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON site_settings TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON payment_claims TO ink_app;--> statement-breakpoint

-- Every artist needs the link. Only the owner of the site changes it.
CREATE POLICY all_read ON site_settings FOR SELECT TO ink_app USING (true);--> statement-breakpoint
CREATE POLICY admin_adds ON site_settings FOR INSERT TO ink_app WITH CHECK ((SELECT is_admin()));--> statement-breakpoint
CREATE POLICY admin_changes ON site_settings FOR UPDATE TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint
CREATE POLICY own_studio ON payment_claims FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY admin_reads ON payment_claims FOR SELECT TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON site_settings, payment_claims FROM %I', api_role);
  END LOOP;
END $$;
