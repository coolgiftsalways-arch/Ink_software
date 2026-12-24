ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE automation_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE message_stops ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

GRANT SELECT, INSERT ON quotes TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON messages TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON automation_settings TO ink_app;--> statement-breakpoint

CREATE POLICY own_studio ON quotes FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON messages FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY own_studio ON automation_settings FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint

-- The app can't read the list of numbers that said STOP. It can only ask
-- about one number, or change one number, through these two functions.
CREATE FUNCTION has_stopped(client_phone text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.message_stops WHERE phone = client_phone) $$;
--> statement-breakpoint
CREATE FUNCTION set_stopped(client_phone text, stopped boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF stopped THEN
    INSERT INTO public.message_stops (phone) VALUES (client_phone) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.message_stops WHERE phone = client_phone;
  END IF;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION has_stopped(text), set_stopped(text, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION has_stopped(text), set_stopped(text, boolean) TO ink_app;--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON quotes, messages, automation_settings, message_stops FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION has_stopped(text), set_stopped(text, boolean) FROM %I', api_role);
  END LOOP;
END $$;
