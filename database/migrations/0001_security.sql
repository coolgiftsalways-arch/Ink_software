-- The app logs in as "ink_app". That user can only do what is allowed here.
-- For each request the server says which studio is logged in (app.studio_id),
-- and the database hides every other studio's rows.

CREATE FUNCTION current_studio_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT nullif(current_setting('app.studio_id', true), '')::uuid $$;
--> statement-breakpoint

ALTER TABLE studios ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE users ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE studio_members ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE enquiry_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- Supabase's public API roles get nothing, even if the Data API is turned on.
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format(
      'REVOKE ALL ON studios, users, studio_members, sessions, clients, enquiries, enquiry_events, audit_log FROM %I',
      api_role
    );
  END LOOP;
END $$;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON studios TO ink_app;--> statement-breakpoint
GRANT UPDATE (name, city) ON studios TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON users TO ink_app;--> statement-breakpoint
GRANT UPDATE (password_hash) ON users TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON studio_members TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON clients TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON enquiries TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON enquiry_events TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO ink_app;--> statement-breakpoint

-- Login has to find people before it knows their studio. These tables hold
-- no client data. A studio's name, city and link are public anyway.
CREATE POLICY read_studios ON studios FOR SELECT TO ink_app USING (true);--> statement-breakpoint
CREATE POLICY add_own_studio ON studios FOR INSERT TO ink_app WITH CHECK (id = current_studio_id());--> statement-breakpoint
CREATE POLICY change_own_studio ON studios FOR UPDATE TO ink_app USING (id = current_studio_id());--> statement-breakpoint
CREATE POLICY login_users ON users FOR ALL TO ink_app USING (true);--> statement-breakpoint
CREATE POLICY read_members ON studio_members FOR SELECT TO ink_app USING (true);--> statement-breakpoint
CREATE POLICY add_own_members ON studio_members FOR INSERT TO ink_app WITH CHECK (studio_id = current_studio_id());--> statement-breakpoint
CREATE POLICY login_sessions ON sessions FOR ALL TO ink_app USING (true);--> statement-breakpoint

-- A studio's own data: only the current studio, for reading and writing.
CREATE POLICY own_studio ON clients FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON enquiries FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON enquiry_events FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON audit_log FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));
