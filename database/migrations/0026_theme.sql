ALTER TABLE studios ADD COLUMN IF NOT EXISTS theme text DEFAULT 'ink-split-left' NOT NULL;--> statement-breakpoint
GRANT UPDATE (theme) ON studios TO ink_app;
