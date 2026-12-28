ALTER TABLE studios ADD COLUMN theme text DEFAULT 'ink-split-left' NOT NULL;--> statement-breakpoint
GRANT UPDATE (theme) ON studios TO ink_app;
