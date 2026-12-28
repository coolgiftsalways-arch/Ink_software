-- The look of the artist's page: one of THEME_IDS in server/themes.ts.
-- Some databases already have the column, with another default.
ALTER TABLE studios ADD COLUMN IF NOT EXISTS theme text DEFAULT 'awwads-wing' NOT NULL;--> statement-breakpoint
ALTER TABLE studios ALTER COLUMN theme SET DEFAULT 'awwads-wing';--> statement-breakpoint
UPDATE studios SET theme = 'awwads-wing' WHERE theme = 'ink-split-left';--> statement-breakpoint
GRANT UPDATE (theme) ON studios TO ink_app;
