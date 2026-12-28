ALTER TABLE razorpay_keys ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON razorpay_keys TO ink_app;--> statement-breakpoint
-- Never part of what an artist or a client asks for.
CREATE POLICY only_admin ON razorpay_keys FOR ALL TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON razorpay_keys FROM %I', api_role);
  END LOOP;
END $$;
