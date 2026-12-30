ALTER TABLE studios ADD COLUMN IF NOT EXISTS hero_size text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE studios ADD COLUMN IF NOT EXISTS hero_position text DEFAULT 'center' NOT NULL;--> statement-breakpoint
ALTER TABLE studios ADD CONSTRAINT studios_hero_size_check CHECK (hero_size IN ('small', 'medium', 'large'));--> statement-breakpoint
ALTER TABLE studios ADD CONSTRAINT studios_hero_position_check CHECK (hero_position IN ('left', 'center', 'right'));--> statement-breakpoint
GRANT UPDATE (hero_size, hero_position) ON studios TO ink_app;
