-- An artist's own email. Numbers from before were all proven by SMS; with a code by email the number isn't.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;--> statement-breakpoint
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_proven boolean NOT NULL DEFAULT true;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));--> statement-breakpoint
GRANT SELECT (email, phone_proven), INSERT (email, phone_proven), UPDATE (email, phone_proven) ON users TO ink_app;--> statement-breakpoint
CREATE TABLE email_codes (
	id uuid PRIMARY KEY,
	purpose text NOT NULL,
	phone text NOT NULL,
	email text NOT NULL,
	code_hash text NOT NULL,
	tries integer NOT NULL DEFAULT 0,
	expires_at timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE email_codes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY login_email_codes ON email_codes FOR ALL TO ink_app USING (true);--> statement-breakpoint
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON email_codes FROM %I', api_role);
  END LOOP;
END $$;
--> statement-breakpoint
-- Last, because the site looks at this table to know that everything above is there.
GRANT SELECT, INSERT, DELETE, UPDATE (tries) ON email_codes TO ink_app;
