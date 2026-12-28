ALTER TABLE studio_plans ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE alert_devices ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE studio_texts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON studio_plans TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON payments TO ink_app;--> statement-breakpoint
GRANT UPDATE (payment_id, paid_at) ON payments TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON alert_devices TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON studio_texts TO ink_app;--> statement-breakpoint
-- What was signed can't be rewritten.
GRANT SELECT, INSERT ON consents TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT ON reviews TO ink_app;--> statement-breakpoint
GRANT UPDATE (reply, hidden_at) ON reviews TO ink_app;--> statement-breakpoint
-- For a client who wants everything about them deleted.
GRANT DELETE ON clients TO ink_app;--> statement-breakpoint
-- Photos move out of the database, into the host's storage.
GRANT UPDATE (data) ON photo_files TO ink_app;--> statement-breakpoint
GRANT UPDATE (data) ON room_photos TO ink_app;--> statement-breakpoint

-- The server sets this only for people on the ADMIN_PHONES list.
CREATE FUNCTION is_admin() RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT coalesce(current_setting('app.is_admin', true), '') = 'yes' $$;
--> statement-breakpoint

-- No client data in these two, just like users and sessions.
CREATE POLICY read_plans ON studio_plans FOR ALL TO ink_app USING (true);--> statement-breakpoint
CREATE POLICY own_devices ON alert_devices FOR ALL TO ink_app USING (true);--> statement-breakpoint
CREATE POLICY own_studio ON payments FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY admin_reads ON payments FOR SELECT TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint
CREATE POLICY admin_reads ON reviews FOR SELECT TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint
CREATE POLICY own_studio ON studio_texts FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON consents FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON reviews FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint

-- Numbers for the admin panel. Only totals: an admin never sees clients.
CREATE FUNCTION admin_totals()
RETURNS TABLE (studio_id uuid, enquiries bigint, photos bigint, last_seen_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Only for admins'; END IF;
  RETURN QUERY SELECT s.id,
    (SELECT count(*) FROM public.enquiries e WHERE e.studio_id = s.id),
    (SELECT count(*) FROM public.photos p WHERE p.studio_id = s.id AND p.kind = 'work'),
    (SELECT max(l.last_seen_at) FROM public.sessions l WHERE l.studio_id = s.id)
  FROM public.studios s;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION admin_totals() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION admin_totals() TO ink_app;--> statement-breakpoint

-- Artists who are already here get the whole free trial, from today.
INSERT INTO studio_plans (studio_id, trial_ends_at)
SELECT id, now() + interval '15 days' FROM studios;--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON studio_plans, payments, alert_devices, studio_texts, consents, reviews FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION is_admin(), admin_totals() FROM %I', api_role);
  END LOOP;
END $$;
