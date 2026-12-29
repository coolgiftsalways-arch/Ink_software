-- First tattoo, cover-up, and colour or black and grey. All optional.
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS answers jsonb;--> statement-breakpoint
GRANT SELECT (answers), INSERT (answers), UPDATE (answers) ON enquiries TO ink_app;
