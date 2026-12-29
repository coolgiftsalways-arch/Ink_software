import { sql } from "drizzle-orm";

import { hasTheme, type Database } from "./db.ts";

/* The looks an artist can choose for their page. Each one has its own folder in
   web/src/themes, with its name, colours and design. */
export const THEME_IDS = [
  "dark-luxury", "awwads-wing", "minimal-editorial", "neo-brutalist", "modern-studio",
  "monochrome", "vintage-craft", "ink-journal", "artistic-collage", "cinematic-photo",
  "minimal-dark", "clean-white", "split-grid", "bold-type", "modern-neon",
  "oriental-ink", "nature-ink", "futuristic", "art-gallery", "raw-studio",
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/* The look of an artist, to select with the rest of the studio. Empty before
   "npm run db:setup" added it. It is not in database/schema.ts, because then
   signing up and logging in would need it too. */
export const themeField = async (db: Database) =>
  (await hasTheme(db)) ? sql<string>`studios.theme` : sql<string>`''`;
