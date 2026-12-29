CREATE TABLE "owner_settings" (
	"server" text NOT NULL,
	"name" text NOT NULL,
	"value" text NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_settings_server_name_pk" PRIMARY KEY("server","name")
);
--> statement-breakpoint
ALTER TABLE owner_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON owner_settings TO ink_app;--> statement-breakpoint
GRANT UPDATE (value, saved_at) ON owner_settings TO ink_app;--> statement-breakpoint
CREATE POLICY only_admin ON owner_settings FOR ALL TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON owner_settings FROM %I', api_role);
  END LOOP;
END $$;
--> statement-breakpoint

-- Deletes an artist with everything they have, and their login. An artist who
-- ever paid stays: the receipts have to be kept.
CREATE FUNCTION admin_delete_studio(wanted uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE people uuid[];
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Only for admins'; END IF;
  PERFORM 1 FROM public.studios WHERE id = wanted FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.payments WHERE studio_id = wanted AND paid_at IS NOT NULL) THEN RETURN false; END IF;
  SELECT array_agg(user_id) INTO people FROM public.studio_members WHERE studio_id = wanted;
  DELETE FROM public.studios WHERE id = wanted;
  DELETE FROM public.users u WHERE u.id = ANY (people)
    AND NOT EXISTS (SELECT 1 FROM public.studio_members m WHERE m.user_id = u.id);
  RETURN true;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION admin_delete_studio(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION admin_delete_studio(uuid) TO ink_app;
