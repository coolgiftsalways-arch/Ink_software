ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS hero_title text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS hero_text text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS contact_phone text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS awards jsonb NOT NULL DEFAULT '[]'::jsonb;--> statement-breakpoint
GRANT SELECT (hero_title, hero_text, contact_phone, contact_email, awards), INSERT (hero_title, hero_text, contact_phone, contact_email, awards), UPDATE (hero_title, hero_text, contact_phone, contact_email, awards) ON portfolios TO ink_app;
