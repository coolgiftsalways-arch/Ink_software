ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS theme_id text;--> statement-breakpoint
GRANT SELECT (theme_id), INSERT (theme_id) ON enquiries TO ink_app;
