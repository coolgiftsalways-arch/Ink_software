ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON ai_usage TO ink_app;--> statement-breakpoint
CREATE POLICY own_studio ON ai_usage FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON ai_usage FROM %I', api_role);
  END LOOP;
END $$;
